// @vitest-environment node
// Runs against a real throwaway SQLite database: cascades, migrations and
// transactions can't be proven with a mocked Prisma client.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

vi.unmock("@/lib/prisma");

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");
const KEEP_PLAYS = "20261226000000_keep_plays_on_user_delete";

const SEED = `
  INSERT INTO User(id,email,passwordHash,updatedAt) VALUES('u1','a@x','h',0),('u2','b@x','h',0);
  INSERT INTO Game(id,name,updatedAt) VALUES('g1','Base',0),('e1','Exp',0);
  INSERT INTO GamePlay(id,gameId,loggedById,updatedAt) VALUES('p1','g1','u2',0),('p2','g1','u1',0);
  INSERT INTO GamePlayPlayer(id,playId,name) VALUES('gp1','p1','Ann'),('gp2','p2','Bob');
  INSERT INTO GamePlayExpansion(id,playId,gameId) VALUES('x1','p1','e1');
`;

describe("lib/plays against a real database", () => {
  let dir: string;
  let prisma: typeof import("./prisma").default;
  let plays: typeof import("./plays");

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "plays-db-"));
    const url = `file:${path.join(dir, "test.db")}`;

    // Seed just before the migration under test, so it runs over existing rows
    const db = await new PrismaLibSql({ url }).connect();
    const migrations = readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort();
    for (const name of migrations) {
      if (name === KEEP_PLAYS) await db.executeScript(SEED);
      await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
    await db.dispose();

    vi.stubEnv("DATABASE_URL", url);
    prisma = (await import("./prisma")).default;
    plays = await import("./plays");
  });

  afterAll(async () => {
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("should keep a play's players and expansions when its logger is deleted", async () => {
    await prisma.user.delete({ where: { id: "u2" } });

    const play = await plays.getGamePlayById("p1");

    expect(play?.loggedById).toBeNull();
    expect(play?.players.map((p) => p.name)).toEqual(["Ann"]);
    expect(play?.expansionsUsed.map((e) => e.id)).toEqual(["e1"]);
  });

  it("should replace players and expansions on update", async () => {
    // Re-sends the same expansion: the delete has to run before the create
    const play = await plays.updateGamePlay(
      "p1",
      "admin",
      { players: [{ name: "Cat" }], expansionIds: ["e1"] },
      true
    );

    expect(play.players.map((p) => p.name)).toEqual(["Cat"]);
    expect(play.expansionsUsed.map((e) => e.id)).toEqual(["e1"]);
  });

  it.each([
    ["an unknown expansion", { expansionIds: ["nope"] }],
    ["an unknown location", { savedLocationId: "nope", expansionIds: [] }],
    ["an invalid date", { playedAt: "not a date", expansionIds: [] }],
  ])("should keep players and expansions when an update has %s", async (_, input) => {
    const before = await plays.getGamePlayById("p1");
    expect(before?.players).toHaveLength(1);
    expect(before?.expansionsUsed).toHaveLength(1);

    await expect(
      plays.updateGamePlay("p1", "admin", { ...input, players: [{ name: "Dan" }] }, true)
    ).rejects.toThrow();

    expect(await plays.getGamePlayById("p1")).toEqual(before);
  });
});
