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

const SCORES = "20261227024522_add_play_scores";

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
  let players: typeof import("./players");

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "plays-db-"));
    const url = `file:${path.join(dir, "test.db")}`;

    // Seed just before the migration under test, so it runs over existing rows
    const db = await new PrismaLibSql({ url }).connect();
    const migrations = readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort();
    for (const name of migrations) {
      if (name === KEEP_PLAYS) await db.executeScript(SEED);
      // A winner recorded before plays had scores or result types
      if (name === SCORES) await db.executeScript("UPDATE GamePlayPlayer SET isWinner=1 WHERE id='gp2'");
      await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
    await db.dispose();

    vi.stubEnv("DATABASE_URL", url);
    prisma = (await import("./prisma")).default;
    plays = await import("./plays");
    players = await import("./players");
  });

  afterAll(async () => {
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("should leave plays from before scores existed as they were", async () => {
    const play = await plays.getGamePlayById("p2");

    expect(play?.outcome).toBeNull();
    expect(play?.players).toMatchObject([{ name: "Bob", isWinner: true, score: null, team: null }]);
    const [{ sql }] = await prisma.$queryRaw<{ sql: string }[]>`
      SELECT sql FROM sqlite_master WHERE name = 'Collection_one_primary'`;
    expect(sql).toContain("WHERE");
  });

  describe("results and scores", () => {
    type Saved = Awaited<ReturnType<typeof plays.createGamePlay>>;
    const rows = (play: Saved) =>
      play.players.map((p) => [p.name, p.isWinner, p.score, p.team]).sort();
    const save = (input: Partial<Parameters<typeof plays.createGamePlay>[1]>) =>
      plays.createGamePlay("u1", { gameId: "g1", players: [], ...input });

    it("should make the winners follow the result type", async () => {
      const won = await save({ outcome: "coop_won", players: [{ name: "Ann" }, { name: "Bob" }] });
      const lost = await save({
        outcome: "coop_lost",
        players: [{ name: "Ann", isWinner: true }, { name: "Bob" }],
      });
      const teams = await save({
        outcome: "team",
        players: [
          { name: "Ann", team: "A", isWinner: true, score: -1.5 },
          { name: "Bob", team: "A" },
          { name: "Cat", team: "B" },
        ],
      });

      expect(rows(won).map((r) => r[1])).toEqual([true, true]);
      expect(rows(lost).map((r) => r[1])).toEqual([false, false]);
      expect(rows(teams)).toEqual([
        ["Ann", true, -1.5, "A"],
        ["Bob", true, null, "A"],
        ["Cat", false, null, "B"],
      ]);
      await expect(save({ players: [{ name: "Ann", team: "A" }] })).rejects.toThrow("team result");
    });

    it("should keep what an edit does not send, and clear what it sends as null", async () => {
      const { id } = await save({
        outcome: "team",
        players: [
          { name: "Ann", team: "A", score: 10, isWinner: true },
          { name: "Bob", team: "B", score: 0 },
        ],
      });
      const update = (input: Parameters<typeof plays.updateGamePlay>[2]) =>
        plays.updateGamePlay(id, "u1", input);

      expect((await update({ notes: "n" })).outcome).toBe("team");
      // A client that knows nothing of scores, teams or result types
      const old = await update({ players: [{ name: "ann", isWinner: true }, { name: "Bob" }] });
      expect(old.outcome).toBe("team");
      expect(rows(old)).toEqual([["Bob", false, 0, "B"], ["ann", true, 10, "A"]]);

      const cleared = await update({
        outcome: null,
        players: [{ name: "Ann", score: null }, { name: "Bob" }],
      });
      expect(cleared.outcome).toBeNull();
      expect(rows(cleared)).toEqual([["Ann", false, null, null], ["Bob", false, 0, null]]);
    });
  });

  it("should keep scores with the right person among namesakes and renamed players", async () => {
    const player = await prisma.player.create({ data: { displayName: "Dee" } });
    const { id } = await plays.createGamePlay("u1", {
      gameId: "g1",
      players: [
        { name: "Dee", score: 5 },
        { name: "Dee", playerId: player.id, score: 9 },
      ],
    });
    const update = async (players: Parameters<typeof plays.updateGamePlay>[2]["players"]) =>
      (await plays.updateGamePlay(id, "u1", { players })).players
        .map((p) => [p.name, !!p.playerId, p.score])
        .sort();

    expect(await update([{ name: "Dee", playerId: player.id }, { name: "Dee" }])).toEqual([
      ["Dee", false, 5],
      ["Dee", true, 9],
    ]);

    await prisma.player.update({ where: { id: player.id }, data: { displayName: "Didi" } });
    await update([{ name: "Didi", playerId: player.id }]);
    await prisma.player.update({ where: { id: player.id }, data: { displayName: "Dora" } });
    // A new guest with the player's former name is somebody else
    expect(await update([{ name: "Didi" }])).toEqual([["Didi", false, null]]);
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

  const save = (input: Parameters<typeof plays.createGamePlay>[1]["players"], playedAt?: string) =>
    plays.createGamePlay("u1", { gameId: "g1", players: input, playedAt });
  const named = (displayName: string) => prisma.player.findMany({ where: { displayName } });

  describe("tracked players", () => {
    it("should reuse a player, ignoring case and spaces but not accents", async () => {
      const ana = await prisma.player.create({ data: { displayName: "Ána" } });

      const play = await save([
        { name: "  áNA ", track: true, isWinner: true },
        { name: "Ana", track: true },
      ]);

      expect(play.players.map((p) => [p.name, p.playerId === ana.id, p.isWinner]).sort()).toEqual([
        ["Ana", false, false],
        ["Ána", true, true],
      ]);
      expect(await named("Ána")).toHaveLength(1);
    });

    it("should refuse the same player twice and save nothing", async () => {
      const ana = (await named("Ána"))[0];
      const before = await prisma.gamePlay.count();

      for (const twice of [
        [{ name: "Ána", playerId: ana.id }, { name: "a\u0301na", track: true }],
        [{ name: "Ána", playerId: ana.id }, { name: "Ána", playerId: ana.id }],
        [{ name: "Twin", track: true }, { name: " twin", track: true }],
      ]) {
        await expect(save(twice)).rejects.toMatchObject({
          status: 400,
          message: expect.stringContaining("is listed twice"),
        });
      }

      expect(await prisma.gamePlay.count()).toBe(before);
      expect(await named("Twin")).toHaveLength(0);
    });

    it("should ask which one when several players share the name", async () => {
      const [one] = await Promise.all(
        ["Sam", "sam "].map((displayName) => prisma.player.create({ data: { displayName } }))
      );

      await expect(save([{ name: "SAM", track: true }])).rejects.toMatchObject({
        status: 400,
        message: expect.stringContaining("more than one player"),
      });
      const play = await save([{ name: "Sam", playerId: one.id }]);
      expect(play.players[0].playerId).toBe(one.id);
    });

    it("should let an old play that holds a player twice be fixed by removing a row", async () => {
      const player = await players.createPlayer({ displayName: "Twice" });
      const row = { name: "Twice", playerId: player.id };
      const { id } = await prisma.gamePlay.create({
        data: { gameId: "g1", loggedById: "u1", players: { create: [row, row] } },
      });

      // Edits that leave the players alone still work
      await plays.updateGamePlay(id, "u1", { notes: "n" });
      await expect(plays.updateGamePlay(id, "u1", { players: [row, row] })).rejects.toThrow("listed twice");
      const fixed = await plays.updateGamePlay(id, "u1", { players: [row] });

      expect(fixed.players).toHaveLength(1);
    });

    it("should answer 409 for a player that no longer exists and keep the play", async () => {
      const before = await plays.getGamePlayById("p1");

      await expect(
        plays.updateGamePlay("p1", "u1", { players: [{ name: "Gone", playerId: "nope" }] }, true)
      ).rejects.toMatchObject({ status: 409, message: "That player no longer exists. Pick them again." });
      await expect(save([{ name: "Gone", playerId: "nope" }])).rejects.toMatchObject({ status: 409 });

      expect(await plays.getGamePlayById("p1")).toEqual(before);
    });

    it("should leave guests unlinked and create one player for concurrent saves", async () => {
      const [a] = await Promise.all([
        save([{ name: "Neo", track: true }, { name: "Guesty" }]),
        save([{ name: "neo", track: true }]),
      ]);

      expect(a.players.find((p) => p.name === "Guesty")?.playerId).toBeNull();
      expect(await named("Guesty")).toHaveLength(0);
      expect(await prisma.player.count({ where: { displayName: { in: ["Neo", "neo"] } } })).toBe(1);
    });

    it("should leave no player behind when the save fails", async () => {
      await expect(
        plays.createGamePlay("u1", { gameId: "nope", players: [{ name: "Orphan", track: true }] })
      ).rejects.toThrow();
      await expect(
        plays.updateGamePlay("p1", "u1", { players: [{ name: "Orphan", track: true }], savedLocationId: "nope" }, true)
      ).rejects.toThrow();

      expect(await named("Orphan")).toHaveLength(0);
    });

    it("should show a renamed player's new name on past plays, also once deleted", async () => {
      const { id, players: [row] } = await save([{ name: "Old", track: true }]);
      await players.updatePlayer(row.playerId!, { displayName: "New" });

      expect((await plays.getGamePlayById(id))?.players[0].name).toBe("New");
      expect((await plays.listGamePlays({ limit: 100 })).find((p) => p.id === id)?.players[0].name).toBe("New");

      await players.deletePlayer(row.playerId!);
      expect((await plays.getGamePlayById(id))?.players[0]).toMatchObject({ name: "New", playerId: null });
    });

    it("should clear first and last name with null", async () => {
      const player = await players.createPlayer({ displayName: "Cl", firstName: "F", lastName: "L" });

      const updated = await players.updatePlayer(player.id, { firstName: null, lastName: null });

      expect([updated.firstName, updated.lastName]).toEqual([null, null]);
    });
  });

  describe("mergePlayers", () => {
    it("should move plays and contributions, keep one row per play and delete the source", async () => {
      const from = await players.createPlayer({ displayName: "Dup" });
      const into = await players.createPlayer({ displayName: "Real" });
      const bystander = await players.createPlayer({ displayName: "Other" });
      const only = await save([{ name: "Dup", playerId: from.id, isWinner: true }]);
      const both = await save([
        { name: "Dup", playerId: from.id, isWinner: true },
        { name: "Real", playerId: into.id },
        { name: "Other", playerId: bystander.id },
      ]);
      await prisma.collection.create({
        data: { id: "c1", name: "c1", games: { create: { gameId: "g1", contributorId: from.id } } },
      });

      expect(await players.mergePlayers(from.id, into.id)).toEqual({ plays: 2 });

      const rows = async (id: string) =>
        (await plays.getGamePlayById(id))!.players.map((p) => [p.name, p.playerId, p.isWinner]).sort();
      expect(await rows(only.id)).toEqual([["Real", into.id, true]]);
      expect(await rows(both.id)).toEqual([
        ["Other", bystander.id, false],
        ["Real", into.id, true],
      ]);
      expect(await prisma.player.findUnique({ where: { id: from.id } })).toBeNull();
      expect((await prisma.collectionGame.findFirst({ where: { collectionId: "c1" } }))?.contributorId).toBe(into.id);
    });

    it("should change nothing for an unknown or identical target", async () => {
      const from = await players.createPlayer({ displayName: "Stay" });
      const play = await save([{ name: "Stay", playerId: from.id }]);

      await expect(players.mergePlayers(from.id, "nope")).rejects.toThrow("Player not found");
      await expect(players.mergePlayers(from.id, from.id)).rejects.toThrow();

      expect((await plays.getGamePlayById(play.id))?.players[0].playerId).toBe(from.id);
    });
  });

  describe("paging", () => {
    it("should walk every play once, newest first, across equal dates and deletes", async () => {
      await prisma.gamePlay.deleteMany();
      for (const day of [1, 2, 2, 2, 2, 3, 4]) {
        await save([{ name: "x" }], `2026-02-0${day}T12:00:00Z`);
      }
      const expected = (await plays.listGamePlays()).map((p) => p.id);

      const first = await plays.getGamePlaysPage({ limit: 3 });
      expect(first.total).toBe(7);
      // The row the cursor came from goes away
      await prisma.gamePlay.delete({ where: { id: first.items[2].id } });

      const seen = first.items.map((p) => p.id);
      let cursor = first.nextCursor;
      while (cursor) {
        const next = await plays.getGamePlaysPage({ limit: 2, cursor });
        expect(next.total).toBe(6);
        seen.push(...next.items.map((p) => p.id));
        cursor = next.nextCursor;
      }

      expect(seen).toEqual(expected);
    });

    it("should have no next page when the last one is exactly full", async () => {
      expect((await plays.getGamePlaysPage({ limit: 6 })).nextCursor).toBeNull();
      expect((await plays.getGamePlaysPage({ limit: 5, gameId: "e1" })).total).toBe(0);
    });
  });
});
