/**
 * A consistent copy of the database to download, without its login sessions and chats.
 *
 * The copy is made with VACUUM INTO and unlinked as soon as it is open.
 * A staging lock lets startup or the next backup clean up after a crash during copying.
 */
import type { Stats } from "node:fs";
import {
  lstat, mkdir, mkdtemp, open, readdir, realpath, rmdir, unlink, writeFile, type FileHandle,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import prisma from "./prisma";
import { HttpError } from "./http-error";

const STAGING_NAME = ".board-game-geek-backup";
const PREFIX = "backup-export-";
const COPY_DIR = /^backup-export-[a-zA-Z0-9]{6}$/;
const COPY_NAME = "copy.db";
const COPY_FILES = new Set([COPY_NAME, `${COPY_NAME}-journal`, `${COPY_NAME}-wal`, `${COPY_NAME}-shm`]);
const BUSY_MESSAGE = "A backup is already being downloaded. Try again when it finishes.";
const SQLITE_BUSY = 5;
const uid = process.geteuid?.();
/** A download that reads nothing for this long stops blocking the next one */
export const STALL_MS = 5 * 60 * 1000;

// One copy at a time in the process (see AGENTS.md on process-wide state)
const state = globalThis as unknown as { backupRunning?: boolean };

function emptyPrivateTables(file: string) {
  const db = new DatabaseSync(file);
  try {
    // Overwrite the rows, not only unlink them: the file is handed out as is
    db.exec("PRAGMA secure_delete = ON; DELETE FROM Session; DELETE FROM ChatMessage; DELETE FROM Chat;");
  } finally {
    db.close();
  }
}

function isPrivateDirectory(entry: Stats): boolean {
  return entry.isDirectory() && (uid === undefined || (entry.uid === uid && (entry.mode & 0o077) === 0));
}

async function stagingDirectory(): Promise<string> {
  const dataPath = process.env.DATA_PATH;
  const base = await realpath(dataPath || tmpdir());
  const { gid, mode } = await lstat(base);
  // A dedicated data mount can grant access to the app's group.
  const trustedGroup = dataPath && gid === process.getegid?.();
  const untrustedWriteBits = trustedGroup ? 0o002 : 0o022;
  // A sticky directory such as /tmp protects our staging directory from being replaced.
  if (uid !== undefined && (mode & untrustedWriteBits) !== 0 && (mode & 0o1000) === 0) {
    throw new Error("Backup staging needs a data or temp directory protected from other users' writes");
  }

  const name = !dataPath && uid !== undefined ? `${STAGING_NAME}-${uid}` : STAGING_NAME;
  const dir = path.join(base, name);
  try {
    await mkdir(dir, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  if (!isPrivateDirectory(await lstat(dir))) {
    throw new Error("Backup staging directory must be a private directory owned by the app");
  }
  return dir;
}

async function lockStaging(dir: string): Promise<DatabaseSync | undefined> {
  const file = path.join(dir, "staging-lock.db");
  try {
    await writeFile(file, "", { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const entry = await lstat(file);
  if (!entry.isFile() || entry.nlink !== 1 || (uid !== undefined && entry.uid !== uid)) {
    throw new Error("Backup staging lock must be a regular file owned by the app");
  }

  const lock = new DatabaseSync(file);
  try {
    // SQLite releases the filesystem lock if the process dies, including across containers.
    lock.exec("BEGIN IMMEDIATE");
    return lock;
  } catch (error) {
    lock.close();
    const { errcode = 0 } = error as { errcode?: number };
    if ((errcode & 0xff) === SQLITE_BUSY) return;
    throw error;
  }
}

async function removeCopy(dir: string): Promise<boolean> {
  const names = await readdir(dir);
  if (names.some((name) => !COPY_FILES.has(name))) return false;

  const files = names.map((name) => path.join(dir, name));
  for (const file of files) {
    const entry = await lstat(file);
    if (!entry.isFile() || entry.nlink !== 1 || (uid !== undefined && entry.uid !== uid)) return false;
  }
  for (const file of files) await unlink(file);
  await rmdir(dir);
  return true;
}

/** The lock is held, so no other process is still writing to staging. */
async function cleanStaging(staging: string) {
  for (const name of await readdir(staging)) {
    if (!COPY_DIR.test(name)) continue;
    const dir = path.join(staging, name);
    if (isPrivateDirectory(await lstat(dir))) await removeCopy(dir);
  }
}

/** Called at startup. An instance making a copy already holds the lock. */
export async function removeStaleCopies() {
  const staging = await stagingDirectory();
  const lock = await lockStaging(staging);
  if (!lock) return;
  try {
    await cleanStaging(staging);
  } finally {
    lock.close();
  }
}

/** Copy the database and return the copy, already removed from disk */
async function openCopy(): Promise<FileHandle> {
  const staging = await stagingDirectory();
  const lock = await lockStaging(staging);
  if (!lock) throw new HttpError(BUSY_MESSAGE, 409);
  let file: FileHandle | undefined;
  try {
    await cleanStaging(staging);
    const dir = await mkdtemp(path.join(staging, PREFIX));
    try {
      const copy = path.join(dir, COPY_NAME);
      await prisma.$executeRaw`VACUUM INTO ${copy}`;
      emptyPrivateTables(copy);
      file = await open(copy, "r");
    } finally {
      if (!(await removeCopy(dir))) throw new Error("Unexpected file in backup staging");
    }
    return file;
  } catch (error) {
    await file?.close();
    throw error;
  } finally {
    lock.close();
  }
}

/**
 * The copy as a stream, and its size. Throws HttpError 409 while another download runs; the
 * stream releases that lock when it ends, is cancelled, stalls or `signal`
 * aborts (the client went away).
 */
export async function createBackup(signal: AbortSignal) {
  if (state.backupRunning) {
    throw new HttpError(BUSY_MESSAGE, 409);
  }
  state.backupRunning = true;

  let file: FileHandle | undefined;
  let size: number;
  try {
    file = await openCopy();
    ({ size } = await file.stat());
  } catch (error) {
    state.backupRunning = false;
    await file?.close();
    throw error;
  }
  const handle = file;

  let done = false;
  let stall: NodeJS.Timeout | undefined;
  const finish = async () => {
    if (done) return;
    done = true;
    clearTimeout(stall);
    state.backupRunning = false;
    await handle.close();
  };
  const waitForReader = () => {
    clearTimeout(stall);
    stall = setTimeout(finish, STALL_MS);
    stall.unref();
  };

  const stream = new ReadableStream<Uint8Array>({
    start: waitForReader,
    async pull(controller) {
      try {
        // A closed handle (stalled or aborted) makes this throw
        const chunk = new Uint8Array(64 * 1024);
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
        if (bytesRead === 0) {
          await finish();
          controller.close();
          return;
        }
        waitForReader();
        controller.enqueue(chunk.subarray(0, bytesRead));
      } catch (error) {
        await finish();
        throw error;
      }
    },
    cancel: finish,
  });

  if (signal.aborted) await finish();
  else signal.addEventListener("abort", () => void finish(), { once: true });

  return { stream, size };
}
