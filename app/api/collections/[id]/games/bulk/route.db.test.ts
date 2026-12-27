// @vitest-environment node
// The bulk endpoint against a real SQLite database: all or nothing, the size
// cap, permissions, and what removal keeps of a game's history.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { AuthError } from "@/lib/http-error";

vi.unmock("@/lib/prisma");

const { requireCollectionManager, enqueueScrapeMany } = vi.hoisted(() => ({
  requireCollectionManager: vi.fn(),
  enqueueScrapeMany: vi.fn(async () => []),
}));
vi.mock("@/lib/auth", () => ({ requireCollectionManager, requireAuth: vi.fn(), getCurrentUser: vi.fn() }));
vi.mock("@/lib/scrape-queue", () => ({ enqueueScrape: vi.fn(), enqueueScrapeMany }));

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");

let dir: string;
let prisma: (typeof import("@/lib/prisma"))["default"];
let POST: (typeof import("./route"))["POST"];

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "bulk-db-"));
  const url = `file:${path.join(dir, "test.db")}`;
  const db = await new PrismaLibSql({ url }).connect();
  for (const name of readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort()) {
    await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
  }
  await db.dispose();
  vi.stubEnv("DATABASE_URL", url);
  prisma = (await import("@/lib/prisma")).default;
  POST = (await import("./route")).POST;
});

beforeEach(async () => {
  vi.clearAllMocks();
  requireCollectionManager.mockResolvedValue({ id: "u", role: "admin" });
  await prisma.collection.deleteMany();
  await prisma.game.deleteMany();
  await prisma.player.deleteMany();
  await prisma.collection.createMany({
    data: [
      { id: "main", name: "Mine", slug: "mine", type: "bgg_sync", isPrimary: true },
      { id: "list", name: "List", slug: "list" },
    ],
  });
  await prisma.game.createMany({ data: ["1", "2", "3"].map((id) => ({ id, name: `Game ${id}` })) });
  await prisma.player.create({ data: { id: "ana", displayName: "Ana" } });
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

async function bulk(collectionId: string, body: object) {
  const response = await POST(
    new NextRequest(`http://localhost/api/collections/${collectionId}/games/bulk`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: collectionId }) }
  );
  return { status: response.status, ...(await response.json()) };
}

const games = (...ids: string[]) => ids.map((gameId) => ({ gameId }));
const links = (collectionId: string) =>
  prisma.collectionGame.findMany({ where: { collectionId }, orderBy: { gameId: "asc" } });

describe("permissions and validation", () => {
  it.each([
    ["Unauthorized", 401],
    ["Forbidden", 403],
  ] as const)("answers %s and changes nothing", async (message, status) => {
    requireCollectionManager.mockRejectedValue(new AuthError(message));
    expect((await bulk("list", { action: "add", games: games("1") })).status).toBe(status);
    expect(await links("list")).toEqual([]);
  });

  it.each([
    [{ action: "drop", games: games("1") }],
    [{ action: "add" }],
    [{ action: "add", games: [] }],
    [{ action: "add", games: ["1"] }],
    [{ action: "add", games: [{ gameId: "" }] }],
    [{ action: "add", games: games("1"), contributorId: 5 }],
  ])("rejects %j", async (body) => {
    expect((await bulk("list", body)).status).toBe(400);
    expect(await links("list")).toEqual([]);
  });

  it("takes 1000 games and no more", async () => {
    const many = Array.from({ length: 1001 }, (_, i) => ({ gameId: String(i + 1), name: "G" }));

    const over = await bulk("list", { action: "add", games: many });
    expect(over).toMatchObject({ status: 400, error: "At most 1000 games at a time" });
    expect(await links("list")).toEqual([]);

    expect(await bulk("list", { action: "add", games: many.slice(0, 1000) })).toMatchObject({
      status: 200,
      count: 1000,
    });
    expect(await links("list")).toHaveLength(1000);
    expect(await bulk("list", { action: "remove", games: many.slice(0, 1000) })).toMatchObject({
      count: 1000,
    });
    expect(await links("list")).toEqual([]);
  });

  it("answers 404 for a list that does not exist", async () => {
    expect((await bulk("gone", { action: "add", games: games("1") })).status).toBe(404);
  });
});

describe("add", () => {
  it("skips what is there, creates unknown games and queues those without details", async () => {
    await prisma.game.update({ where: { id: "1" }, data: { lastScraped: new Date() } });
    await bulk("list", { action: "add", games: games("1") });

    const result = await bulk("list", {
      action: "add",
      games: [...games("1", "2", "2"), { gameId: "99", name: "New", yearPublished: 2020 }],
      contributorId: "ana",
    });

    expect(result).toMatchObject({ status: 200, count: 2 });
    expect((await links("list")).map((l) => [l.gameId, l.contributorId])).toEqual([
      ["1", null],
      ["2", "ana"],
      ["99", "ana"],
    ]);
    // 2 was known but has no details either; 1 has them
    expect(enqueueScrapeMany).toHaveBeenLastCalledWith([
      { id: "99", name: "New" },
      { id: "2", name: "Game 2" },
    ]);
  });

  it("brings a previously owned game back as added by hand", async () => {
    await prisma.collectionGame.create({
      data: { collectionId: "main", gameId: "1", addedBy: "sync", removedAt: new Date(), notes: "n" },
    });

    expect(await bulk("main", { action: "add", games: games("1") })).toMatchObject({ count: 1 });

    expect((await links("main"))[0]).toMatchObject({ removedAt: null, addedBy: "manual", notes: "n" });
  });

  it.each([
    ["an unknown game without a name", { games: games("1", "99") }],
    // Fails on the last write, after the game was created
    ["an unknown contributor", { games: [{ gameId: "99", name: "New" }], contributorId: "nobody" }],
  ])("adds nothing with %s", async (_, body) => {
    expect((await bulk("list", { action: "add", ...body })).status).toBe(400);

    expect(await links("list")).toEqual([]);
    expect(await prisma.game.count()).toBe(3);
    expect(enqueueScrapeMany).not.toHaveBeenCalled();
  });
});

describe("remove", () => {
  it("keeps the primary collection's history, and deletes the rest", async () => {
    const soldOn = new Date("2020-01-01");
    await prisma.game.create({ data: { id: "4", name: "Game 4" } });
    await prisma.collectionGame.createMany({
      data: [
        { collectionId: "main", gameId: "1", notes: "Gift" },
        { collectionId: "main", gameId: "2" },
        { collectionId: "main", gameId: "3", removedAt: soldOn },
        { collectionId: "main", gameId: "4", acquisitionDate: soldOn, removedAt: soldOn },
        { collectionId: "list", gameId: "1", notes: "Only the primary keeps one" },
      ],
    });

    const request = { action: "remove", games: games("1", "2", "3", "4", "missing") };
    expect(await bulk("main", request)).toMatchObject({ status: 200, count: 2 });
    expect(await bulk("main", request)).toMatchObject({ status: 200, count: 0 });
    await bulk("list", { action: "remove", games: games("1") });

    const kept = await links("main");
    expect(kept.map((l) => l.gameId)).toEqual(["1", "3", "4"]);
    expect(kept[0].removedAt).toBeInstanceOf(Date);
    // Already marked: keeps its day
    expect(kept[1].removedAt).toEqual(soldOn);
    expect(kept[2]).toMatchObject({ acquisitionDate: soldOn, removedAt: soldOn });
    expect(await links("list")).toEqual([]);
  });
});

describe("contributor", () => {
  beforeEach(async () => {
    await bulk("list", { action: "add", games: games("1", "2") });
  });

  it("assigns and clears the games named", async () => {
    const result = await bulk("list", { action: "contributor", games: games("1", "3"), contributorId: "ana" });

    expect(result).toMatchObject({ status: 200, count: 1 });
    expect((await links("list")).map((l) => l.contributorId)).toEqual(["ana", null]);

    await bulk("list", { action: "contributor", games: games("1"), contributorId: null });
    expect((await links("list")).map((l) => l.contributorId)).toEqual([null, null]);
  });

  it.each(["ana", null])("counts only current games whose contributor changes to %s", async (contributorId) => {
    const removedAt = new Date("2020-01-01");
    const previousContributor = contributorId ? null : "ana";
    await prisma.collectionGame.createMany({
      data: [
        { collectionId: "main", gameId: "1", contributorId },
        { collectionId: "main", gameId: "2", contributorId: previousContributor },
        { collectionId: "main", gameId: "3", contributorId: previousContributor, removedAt },
      ],
    });

    const request = { action: "contributor", games: games("1", "2", "3", "missing"), contributorId };
    expect(await bulk("main", request)).toMatchObject({ status: 200, count: 1 });
    expect(await bulk("main", request)).toMatchObject({ status: 200, count: 0 });
    expect(await links("main")).toMatchObject([
      { contributorId },
      { contributorId },
      { contributorId: previousContributor, removedAt },
    ]);
  });

  it("changes nothing for an unknown player", async () => {
    const result = await bulk("list", { action: "contributor", games: games("1", "2"), contributorId: "nobody" });

    expect(result.status).toBe(400);
    expect((await links("list")).map((l) => l.contributorId)).toEqual([null, null]);
  });
});
