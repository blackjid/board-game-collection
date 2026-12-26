// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Runs the real entrypoint in a throwaway copy of the image's /app layout
let app: string;

const snapshots = () =>
  readdirSync(path.join(app, "data"))
    .filter((name) => name.includes(".pre-migration-"))
    .sort();

function start(shellSetup = "") {
  const result = spawnSync("sh", ["-c", `${shellSetup} exec sh docker-entrypoint.sh`], {
    cwd: app,
    encoding: "utf8",
    env: {
      NODE_ENV: "production",
      PATH: process.env.PATH,
      DATA_PATH: path.join(app, "data"),
    },
  });
  const output = result.stdout + result.stderr;
  return { status: result.status, output, started: output.includes("SERVER STARTED") };
}

async function query(sql: string, file = "games.db") {
  const url = `file:${path.join(app, "data", file)}`;
  const db = await new PrismaLibSql({ url }).connect();
  try {
    return (await db.queryRaw({ sql, args: [], argTypes: [] })).rows.map((row) => row[0]);
  } finally {
    await db.dispose();
  }
}

function addMigration(name: string, sql: string) {
  mkdirSync(path.join(app, "prisma/migrations", name));
  writeFileSync(path.join(app, "prisma/migrations", name, "migration.sql"), sql);
}

describe("docker-entrypoint.sh", { timeout: 60_000 }, () => {
  beforeEach(() => {
    app = mkdtempSync(path.join(tmpdir(), "entrypoint-"));
    mkdirSync(path.join(app, "data"));
    mkdirSync(path.join(app, "dist"));
    writeFileSync(path.join(app, "dist/server.js"), 'console.log("SERVER STARTED")');
    symlinkSync(path.resolve("node_modules"), path.join(app, "node_modules"));
    cpSync("prisma/migrations", path.join(app, "prisma/migrations"), { recursive: true });
    copyFileSync("prisma/schema.prisma", path.join(app, "prisma/schema.prisma"));
    copyFileSync("prisma.config.prod.js", path.join(app, "prisma.config.js"));
    for (const file of ["docker-entrypoint.sh", "docker-snapshot.mjs"]) {
      copyFileSync(file, path.join(app, file));
    }
  });

  afterEach(() => rmSync(app, { recursive: true, force: true }));

  it("creates a new database without a snapshot and does not print its URL", () => {
    const run = start();

    expect(run).toMatchObject({ status: 0, started: true });
    expect(run.output).not.toContain("Database URL");
    expect(snapshots()).toEqual([]);
  });

  it("takes no snapshot when the database is up to date", () => {
    start();

    expect(start()).toMatchObject({ status: 0, started: true });
    expect(snapshots()).toEqual([]);
  });

  it("snapshots before pending migrations and keeps the latest three", async () => {
    start();
    for (let i = 1; i <= 4; i++) {
      addMigration(`2999010${i}000000_step`, `CREATE TABLE "step${i}" ("id" TEXT);`);
      expect(start()).toMatchObject({ status: 0, started: true });
    }

    const kept = snapshots();
    expect(kept).toHaveLength(3);
    // The newest one is the database as it was before the fourth migration
    const tables = await query("SELECT name FROM sqlite_master WHERE name LIKE 'step%'", kept[2]);
    expect(tables.sort()).toEqual(["step1", "step2", "step3"]);
    expect(await query("PRAGMA integrity_check", kept[2])).toEqual(["ok"]);
  });

  it("stops on a failed migration and keeps the good snapshot across restarts", () => {
    start();
    addMigration("29990101000000_broken", "CREATE TABLE half (id TEXT); SELECT * FROM missing;");

    const first = start();
    const [snapshot] = snapshots();

    expect(first).toMatchObject({ status: 1, started: false });
    expect(first.output).toContain("database migration failed");
    expect(first.output).toContain(snapshot);

    for (let i = 0; i < 3; i++) {
      const again = start();
      expect(again).toMatchObject({ status: 1, started: false });
      expect(again.output).toContain(snapshot);
    }
    expect(snapshots()).toEqual([snapshot]);
  });

  it("keeps older snapshots when a migration cannot even start", () => {
    start();
    for (let i = 1; i <= 2; i++) {
      addMigration(`2999010${i}000000_step`, `CREATE TABLE "step${i}" ("id" TEXT);`);
      start();
    }
    // No migration.sql: Prisma gives up before recording anything
    mkdirSync(path.join(app, "prisma/migrations/29990103000000_empty"));
    expect(start()).toMatchObject({ status: 1, started: false });
    const kept = snapshots();
    expect(kept).toHaveLength(3);

    for (let i = 0; i < 3; i++) {
      const again = start();
      expect(again).toMatchObject({ status: 1, started: false });
      expect(again.output).toContain(kept[2]);
    }
    expect(snapshots()).toEqual(kept);
  });

  it.each(["missing", "empty"])("does not start over a %s database that has snapshots", (state) => {
    const data = (name: string) => path.join(app, "data", name);
    writeFileSync(data("games.db.pre-migration-20260101T000000000Z.bak"), "old");
    writeFileSync(data("games.db.pre-migration-20260201T000000000Z.bak"), "new");
    if (state === "empty") writeFileSync(data("games.db"), "");

    const run = start();

    expect(run).toMatchObject({ status: 1, started: false });
    expect(run.output).toContain("20260201T000000000Z.bak");
    expect(run.output).not.toContain("20260101T000000000Z.bak");
  });

  it("removes what a killed backup left behind", () => {
    const partial = "games.db.pre-migration-20260101T000000000Z.bak.tmp";
    writeFileSync(path.join(app, "data", partial), "half");
    writeFileSync(path.join(app, "data", `${partial}-journal`), "half");

    expect(start()).toMatchObject({ status: 0, started: true });
    expect(snapshots()).toEqual([]);
  });

  it("does not migrate when the disk cannot take the snapshot", async () => {
    start();
    addMigration("29990101000000_step", 'CREATE TABLE "step1" ("id" TEXT);');

    // A file size limit stands in for a full disk: writes past it fail
    const run = start("trap '' XFSZ; ulimit -f 16;");

    expect(run).toMatchObject({ status: 1, started: false });
    expect(run.output).toContain("the database backup step failed");
    expect(snapshots()).toEqual([]);
    expect(await query("SELECT name FROM sqlite_master WHERE name = 'step1'")).toEqual([]);
  });
});
