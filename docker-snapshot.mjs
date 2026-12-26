// Run by docker-entrypoint.sh before `prisma migrate deploy`: copies the database
// when there are migrations to apply. Prints the copy's path on stdout.
import {
  closeSync,
  fsyncSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const KEEP = 3;

const url = process.env.DATABASE_URL ?? "";
if (!url.startsWith("file:")) {
  console.error("Not a local SQLite file: no pre-migration snapshot.");
  process.exit(0);
}
const file = path.resolve(url.slice("file:".length).split("?")[0]);
const dir = path.dirname(file);
const prefix = `${path.basename(file)}.pre-migration-`;
const list = (suffix) =>
  readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith(suffix))
    .sort()
    .map((name) => path.join(dir, name));

function flush(target) {
  const fd = openSync(target, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function snapshot() {
  // Left by a run that was killed while copying
  [...list(".tmp"), ...list(".tmp-journal")].forEach((leftover) => rmSync(leftover));

  if (!statSync(file, { throwIfNoEntry: false })?.size) {
    const newest = list(".bak").at(-1);
    if (!newest) return; // new database
    // Snapshots without a database: something went wrong, so don't start empty
    throw new Error(
      `${file} is missing or empty, but there is a snapshot of it: ${newest}. ` +
        "Restore it, or move the snapshots away to start empty."
    );
  }

  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout = 30000");
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  if (tables.length === 0) return;

  const rows = tables.some((table) => table.name === "_prisma_migrations")
    ? db.prepare("SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations").all()
    : [];

  // After a failed migration the database may be half changed. Copying it again on
  // every restart would push the good snapshot out.
  if (rows.some((row) => !row.finished_at && !row.rolled_back_at)) {
    console.error("A previous migration failed: keeping the existing snapshots.");
    return list(".bak").at(-1);
  }

  const applied = new Set(rows.filter((row) => !row.rolled_back_at).map((row) => row.migration_name));
  const pending = readdirSync("prisma/migrations", { withFileTypes: true }).filter(
    (entry) => entry.isDirectory() && !applied.has(entry.name)
  );
  if (pending.length === 0) return;

  const previous = list(".bak").at(-1);
  const target = path.join(dir, `${prefix}${new Date().toISOString().replace(/[-:.]/g, "")}.bak`);
  const partial = `${target}.tmp`;
  console.error(`${pending.length} pending migration(s): saving ${target}`);
  try {
    db.prepare("VACUUM INTO ?").run(partial);
    // A migration that fails before it is recorded leaves the database as it
    // was. Keeping a copy per restart would push the older snapshots out.
    if (previous && readFileSync(partial).equals(readFileSync(previous))) {
      rmSync(partial);
      console.error(`The database has not changed since ${previous}.`);
      return previous;
    }
    flush(partial);
    renameSync(partial, target);
    flush(dir);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
  db.close();

  // Only after the new one is safely written
  list(".bak").slice(0, -KEEP).forEach((old) => rmSync(old));
  return target;
}

try {
  const saved = snapshot();
  if (saved) console.log(saved);
} catch (error) {
  console.error(`ERROR: not migrating, the database backup step failed: ${error.message}`);
  console.error(`Nothing was changed. Check ${dir} (contents, free space, permissions), then restart.`);
  process.exit(1);
}
