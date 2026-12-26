/**
 * A consistent copy of the database to download, without its login sessions.
 *
 * The copy is made with VACUUM INTO and unlinked as soon as it is open, so no
 * file is left behind however the download ends.
 */
import { mkdtemp, open, readdir, rm, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import prisma from "./prisma";
import { HttpError } from "./http-error";

const PREFIX = "backup-export-";
/** A download that reads nothing for this long stops blocking the next one */
export const STALL_MS = 5 * 60 * 1000;

// One copy at a time in the process (see AGENTS.md on process-wide state)
const state = globalThis as unknown as { backupRunning?: boolean };

function emptySessions(file: string) {
  const db = new DatabaseSync(file);
  try {
    // Overwrite the rows, not only unlink them: the file is handed out as is
    db.exec("PRAGMA secure_delete = ON; DELETE FROM Session;");
  } finally {
    db.close();
  }
}

const baseDir = () => process.env.DATA_PATH || tmpdir();

/** Copies left by a process that was killed while making one */
export async function removeStaleCopies() {
  const base = baseDir();
  for (const name of await readdir(base)) {
    if (name.startsWith(PREFIX)) await rm(path.join(base, name), { recursive: true, force: true });
  }
}

/** Copy the database and return the copy, already removed from disk */
async function openCopy(): Promise<FileHandle> {
  await removeStaleCopies();
  const dir = await mkdtemp(path.join(baseDir(), PREFIX));
  try {
    const copy = path.join(dir, "copy.db");
    await prisma.$executeRaw`VACUUM INTO ${copy}`;
    emptySessions(copy);
    return await open(copy, "r");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * The copy as a stream, and its size. Throws HttpError 409 while another download runs; the
 * stream releases that lock when it ends, is cancelled, stalls or `signal`
 * aborts (the client went away).
 */
export async function createBackup(signal: AbortSignal) {
  if (state.backupRunning) {
    throw new HttpError("A backup is already being downloaded. Try again when it finishes.", 409);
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
