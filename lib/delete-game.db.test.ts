// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

let db: TestDb;
let main: string;
let lib: typeof import("@/lib/delete-game");
const admin = { id: "admin", role: "admin" };
const manager = { id: "manager", role: "collection_manager" };

beforeAll(async () => {
  db = await createTestDb();
  lib = await import("@/lib/delete-game");
  await db.prisma.user.createMany({
    data: [admin, manager].map((u) => ({ ...u, email: `${u.id}@example.test`, passwordHash: "x" })),
  });
  // The migrations create the primary collection
  main = (await db.prisma.collection.findFirstOrThrow({ where: { isPrimary: true } })).id;
  await db.prisma.collection.create({ data: { id: "list", name: "List" } });
});
afterAll(() => db.cleanup());

beforeEach(async () => {
  const { game, collectionGame, gamePlay, gameRelationship, scrapeJob } = db.prisma;
  await scrapeJob.deleteMany();
  await game.deleteMany();
  await game.createMany({ data: [{ id: "1", name: "One" }, { id: "2", name: "Two" }] });
  await gameRelationship.create({ data: { fromGameId: "1", toGameId: "2", type: "expands" } });
  await collectionGame.createMany({
    data: [
      { collectionId: main, gameId: "1", notes: "gift" },
      { collectionId: "list", gameId: "1" },
      { collectionId: main, gameId: "2" },
    ],
  });
  await gamePlay.create({
    data: { gameId: "1", loggedById: "manager", players: { create: { name: "Ana" } } },
  });
  await gamePlay.create({
    data: { id: "base", gameId: "2", loggedById: "manager", expansionsUsed: { create: { gameId: "1" } } },
  });
  await scrapeJob.create({ data: { gameId: "1", gameName: "One" } });
});

it("erases the game and all that hangs off it, and nothing else", async () => {
  const p = db.prisma;
  expect(await lib.getGameDeletion("1", manager)).toEqual({
    plays: 1,
    asExpansion: 1,
    lists: 1,
    lockedLists: [],
    hasNotes: true,
    loans: 0,
    rulebooks: 0,
    hasHouseRules: false,
    blockedBy: 0,
  });
  await lib.deleteGame("1", manager, 1);

  expect((await p.game.findMany()).map((g) => g.id)).toEqual(["2"]);
  expect((await p.collectionGame.findMany()).map((l) => l.gameId)).toEqual(["2"]);
  expect((await p.gamePlay.findMany()).map((play) => play.id)).toEqual(["base"]);
  for (const left of [
    p.gamePlayPlayer.count(),
    p.gamePlayExpansion.count(),
    p.gameRelationship.count(),
    p.scrapeJob.count(),
  ]) {
    expect(await left).toBe(0);
  }
  await expect(lib.deleteGame("1", manager, 0)).rejects.toMatchObject({ code: "P2025" });
});

it.each(["admin", null])("leaves plays logged by %s to an admin", async (loggedById) => {
  await db.prisma.gamePlay.update({ where: { id: "base" }, data: { loggedById } });
  expect((await lib.getGameDeletion("1", manager)).blockedBy).toBe(1);
  await expect(lib.deleteGame("1", manager, 1)).rejects.toMatchObject({ status: 403 });
  expect(await db.prisma.game.count()).toBe(2);
  await lib.deleteGame("1", admin, 1);
  expect(await db.prisma.game.count()).toBe(1);
});

it("stops when a play was logged since the user agreed", async () => {
  await expect(lib.deleteGame("1", admin, 0)).rejects.toMatchObject({ status: 409 });
  expect(await db.prisma.gamePlay.count()).toBe(2);
});

it("takes the game out of a locked list too, and names it first", async () => {
  await db.prisma.collection.update({ where: { id: "list" }, data: { isLocked: true } });
  expect(await lib.getGameDeletion("1", manager)).toMatchObject({ lists: 1, lockedLists: ["List"] });
  await lib.deleteGame("1", manager, 1);
  expect(await db.prisma.collectionGame.count({ where: { collectionId: "list" } })).toBe(0);
  await db.prisma.collection.update({ where: { id: "list" }, data: { isLocked: false } });
});
