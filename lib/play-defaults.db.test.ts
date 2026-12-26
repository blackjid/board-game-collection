// @vitest-environment node
// Runs against a real throwaway SQLite database, built by the migrations
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

vi.unmock("@/lib/prisma");

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");

describe("logging from a pick session and prefill, against a real database", () => {
  let dir: string;
  let prisma: typeof import("./prisma").default;
  let plays: typeof import("./plays");
  let defaults: typeof import("./play-defaults");

  const log = (extra: object = {}) =>
    plays.createGamePlay("u1", { gameId: "g1", players: [{ name: "Ann", track: true }], ...extra });

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "play-defaults-db-"));
    const url = `file:${path.join(dir, "test.db")}`;

    const db = await new PrismaLibSql({ url }).connect();
    for (const name of readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort()) {
      await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
    await db.dispose();

    vi.stubEnv("DATABASE_URL", url);
    prisma = (await import("./prisma")).default;
    plays = await import("./plays");
    defaults = await import("./play-defaults");

    await prisma.user.create({ data: { id: "u1", email: "a@x", passwordHash: "h" } });
    await prisma.game.createMany({ data: [{ id: "g1", name: "Base" }, { id: "g2", name: "Two" }] });
    await prisma.player.createMany({
      data: [
        { id: "pa", displayName: "Pili", lastName: "Araya" },
        { id: "pb", displayName: "Pili", lastName: "Bravo" },
      ],
    });
    await prisma.pickSession.create({
      data: {
        code: "ABC123",
        status: "completed",
        hostName: "Ann",
        filtersJson: "{}",
        gameIdsJson: '["g1","g2"]',
        players: { create: [{ name: "Ann", joinedAt: new Date(1) }, { name: "pili", joinedAt: new Date(2) }] },
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("has nothing to suggest before the first play", async () => {
    expect(await defaults.getPlayDefaults()).toEqual({
      recentPlayers: [],
      lastGroup: [],
      lastLocation: null,
      sessionPlayers: [],
      loggedGameIds: [],
    });
  });

  it("logs a game once per session", async () => {
    await log({ sessionCode: "abc123", playedAt: "2020-01-01T12:00:00Z", location: "Home" });

    await expect(log({ sessionCode: "ABC123" })).rejects.toMatchObject({ status: 409 });
    // Another game of the session is another play
    await log({ sessionCode: "ABC123", gameId: "g2", playedAt: "2019-01-01T12:00:00Z" });

    expect((await defaults.getPlayDefaults("ABC123")).loggedGameIds.sort()).toEqual(["g1", "g2"]);
    expect(await prisma.gamePlay.count()).toBe(2);
  });

  it("links only a finished session that had the game", async () => {
    await prisma.pickSession.create({
      data: { code: "OPEN00", hostName: "Ann", filtersJson: "{}", gameIdsJson: '["g1"]' },
    });
    const before = await prisma.gamePlay.count();

    await expect(log({ sessionCode: "OPEN00" })).rejects.toMatchObject({
      status: 400,
      message: "That pick session has not finished yet",
    });
    await prisma.pickSession.update({ where: { code: "OPEN00" }, data: { status: "completed" } });
    await expect(log({ sessionCode: "OPEN00", gameId: "g2" })).rejects.toMatchObject({
      status: 400,
      message: "That game was not part of the pick session",
    });
    expect(await prisma.gamePlay.count()).toBe(before);
  });

  it("still logs a play whose session is gone", async () => {
    await log({ sessionCode: "GONE00", playedAt: "2018-01-01T12:00:00Z" });
    expect(await prisma.gamePlay.count({ where: { pickSessionId: null } })).toBe(1);
  });

  it("takes the group and location from the latest play, not the last one logged", async () => {
    await log({
      playedAt: "2021-01-01T12:00:00Z",
      location: "Club",
      players: [{ name: "Pili", playerId: "pb" }, { name: "Zoe" }],
    });
    await log({ playedAt: "2017-01-01T12:00:00Z", location: "Old place" });

    const found = await defaults.getPlayDefaults("ABC123");

    expect(found.lastLocation).toEqual({ location: "Club", savedLocationId: null });
    expect(found.lastGroup).toEqual([
      { name: "Pili", playerId: "pb", isGuest: false, label: "Bravo" },
      { name: "Zoe", playerId: null, isGuest: true },
    ]);
    expect(found.recentPlayers.map((p) => p.label ?? p.name)).toEqual(["Bravo", "Ann"]);
    const [ann, pili] = found.sessionPlayers;
    expect(ann).toMatchObject({ name: "Ann", isGuest: false });
    expect(ann.playerId).toBeTruthy();
    expect(pili.playerId).toBeNull();
    expect(pili.choices).toEqual([
      { playerId: "pa", name: "Pili", label: "Araya", plays: 0 },
      { playerId: "pb", name: "Pili", label: "Bravo", plays: 1 },
    ]);
  });

  it("takes the one logged last of two plays on the same day", async () => {
    const playedAt = new Date("2022-01-01T12:00:00Z");
    // Inserted newest first, so that neither row order nor id decides
    for (const [id, location, createdAt] of [["t2", "Later", 2000], ["t1", "Earlier", 1000]] as const) {
      await prisma.gamePlay.create({
        data: { id, gameId: "g1", playedAt, location, createdAt: new Date(createdAt) },
      });
    }
    expect((await defaults.getPlayDefaults()).lastLocation?.location).toBe("Later");
    await prisma.gamePlay.update({ where: { id: "t1" }, data: { createdAt: new Date(3000) } });
    expect((await defaults.getPlayDefaults()).lastLocation?.location).toBe("Earlier");
  });

  it("keeps the play when its session is deleted", async () => {
    await prisma.pickSession.delete({ where: { code: "ABC123" } });
    expect(await prisma.gamePlay.count()).toBe(7);
    expect(await prisma.gamePlay.count({ where: { pickSessionId: { not: null } } })).toBe(0);
  });
});
