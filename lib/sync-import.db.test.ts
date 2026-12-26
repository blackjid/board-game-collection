// @vitest-environment node
// What a BGG sync may and may not overwrite, against a real database.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";
import type { BggClient, BggCollectionItem } from "@/lib/bgg/types";

vi.unmock("@/lib/prisma");

const getCollection = vi.hoisted(() => vi.fn<BggClient["getCollection"]>());
vi.mock("@/lib/bgg", () => ({ getBggClient: () => ({ getCollection }) }));

const item = (id: string, name: string): BggCollectionItem =>
  ({ id, name, yearPublished: 2001, isExpansion: false }) as BggCollectionItem;

describe("sync import against a real database", () => {
  let db: TestDb;
  let sync: typeof import("./sync");

  beforeAll(async () => {
    db = await createTestDb();
    sync = await import("./sync");
  });

  beforeEach(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    await db.prisma.collection.deleteMany();
    await db.prisma.game.deleteMany();
    await db.prisma.game.create({
      data: { id: "1", name: "Old name", rating: 7.5, selectedThumbnail: "chosen.png", isExpansion: true },
    });
    await db.prisma.game.create({ data: { id: "9", name: "Added by hand" } });
    await db.prisma.collection.create({
      data: {
        id: "main",
        name: "Main",
        isPrimary: true,
        bggUsername: "example",
        games: { create: [{ gameId: "1" }, { gameId: "9" }] },
      },
    });
  });

  afterAll(() => db.cleanup());

  const links = () => db.prisma.collectionGame.findMany({ orderBy: { gameId: "asc" } });

  it("should update names without losing scraped data, choices or games added by hand", async () => {
    getCollection.mockResolvedValue({
      games: [item("1", "New name"), item("2", "Fresh")],
      complete: true,
    });

    const result = await sync.syncCollection("main");
    await sync.syncCollection("main");

    expect(result).toMatchObject({ success: true, created: 1, updated: 1, newGameIds: ["2"] });
    expect(await db.prisma.game.findUnique({ where: { id: "1" } })).toMatchObject({
      name: "New name",
      rating: 7.5,
      selectedThumbnail: "chosen.png",
      isExpansion: true,
    });
    expect((await links()).map((l) => [l.gameId, l.addedBy])).toEqual([
      ["1", "manual"],
      ["2", "sync"],
      ["9", "manual"],
    ]);
  });

  it("should import nothing when one game cannot be saved", async () => {
    getCollection.mockResolvedValue({
      games: [item("2", "Fresh"), item("3", null as unknown as string)],
      complete: true,
    });

    const result = await sync.syncCollection("main");

    expect(result).toMatchObject({ success: false, error: expect.stringContaining("name") });
    expect(await db.prisma.game.count()).toBe(2);
    expect((await links()).map((l) => l.gameId)).toEqual(["1", "9"]);
    const collection = await db.prisma.collection.findUnique({ where: { id: "main" } });
    expect(collection).toMatchObject({ lastSyncedAt: null, syncFailureCount: 1 });
  });
});
