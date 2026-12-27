// @vitest-environment node
// Importing from BoardGameGeek: only looks, against a real database
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { BggError } from "@/lib/bgg/errors";
import { AuthError } from "@/lib/http-error";
import { createTestDb } from "@/test/db";

vi.unmock("@/lib/prisma");
const { getCollection, requireAdmin } = vi.hoisted(() => ({
  getCollection: vi.fn(),
  requireAdmin: vi.fn(),
}));
vi.mock("@/lib/bgg", () => ({ getBggClient: () => ({ getCollection }) }));
vi.mock("@/lib/auth", () => ({ requireAdmin }));

let db: Awaited<ReturnType<typeof createTestDb>>;
let prisma: (typeof import("@/lib/prisma"))["default"];
let route: typeof import("./route");

const game = (id: string, name = `Game ${id}`) => ({ id, name, yearPublished: 2020, isExpansion: false });
const check = async (body: object) => {
  const response = await route.POST(
    new NextRequest("http://localhost/api/collection/import", {
      method: "POST",
      body: JSON.stringify(body),
    })
  );
  return { status: response.status, ...(await response.json()) };
};
const links = () => prisma.collectionGame.findMany({ orderBy: { gameId: "asc" } });
const username = async () =>
  (await prisma.collection.findFirstOrThrow({ where: { isPrimary: true } })).bggUsername;

beforeAll(async () => {
  db = await createTestDb();
  prisma = (await import("@/lib/prisma")).default;
  route = await import("./route");
});
afterAll(async () => {
  await db.cleanup();
});

beforeEach(async () => {
  vi.clearAllMocks();
  requireAdmin.mockResolvedValue({ id: "a", role: "admin" });
  await prisma.collection.deleteMany();
  await prisma.game.deleteMany();
  await prisma.game.createMany({
    data: [
      { ...game("1"), lastScraped: new Date() },
      game("2"),
      game("3"),
      game("4"),
    ],
  });
  await prisma.collection.create({
    data: {
      id: "main",
      name: "Mine",
      isPrimary: true,
      games: {
        create: [{ gameId: "1" }, { gameId: "2" }, { gameId: "3", removedAt: new Date() }],
      },
    },
  });
  // Only on another list: still missing from the collection
  await prisma.collection.create({
    data: { id: "list", name: "Party", games: { create: { gameId: "4" } } },
  });
});

describe("POST /api/collection/import", () => {
  it("lists what is missing and changes no game", async () => {
    const before = await links();
    getCollection.mockResolvedValue({
      games: [game("9", "Zoo"), game("1", "Renamed there"), game("3"), game("4"), game("9", "Zoo")],
      complete: true,
    });

    expect(await check({ username: " alice " })).toEqual({
      status: 200,
      missing: [game("4"), game("9", "Zoo")],
      previouslyOwned: [game("3")],
      here: 1,
      complete: true,
    });

    expect(getCollection).toHaveBeenCalledWith("alice");
    // 2 is not on BoardGameGeek: it stays as it is
    expect(await links()).toEqual(before);
    expect(await prisma.game.findMany({ where: { id: { in: ["1", "9"] } } })).toMatchObject([
      { id: "1", name: "Game 1" },
    ]);
    expect(await username()).toBe("alice");
  });

  it("says when the list is incomplete", async () => {
    getCollection.mockResolvedValue({ games: [], complete: false });
    expect(await check({ username: "alice" })).toMatchObject({ complete: false, missing: [], here: 0 });
  });

  it("answers a BoardGameGeek failure with its code, and does not remember the name", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getCollection.mockRejectedValue(new BggError("BGG_QUEUED", "Still preparing"));

    const answer = await check({ username: "alice" });

    expect(answer).toMatchObject({ code: "BGG_QUEUED", error: "Still preparing" });
    expect(answer.status).toBeGreaterThanOrEqual(500);
    expect(await username()).toBeNull();
  });

  it.each([{}, { username: "  " }, { username: 5 }, { username: "x".repeat(101) }])(
    "refuses %j",
    async (body) => {
      expect((await check(body)).status).toBe(400);
      expect(getCollection).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["Unauthorized", 401],
    ["Forbidden", 403],
  ] as const)("answers %s without asking BoardGameGeek", async (message, status) => {
    requireAdmin.mockRejectedValue(new AuthError(message));
    expect((await check({ username: "alice" })).status).toBe(status);
    expect((await route.GET()).status).toBe(status);
    expect(getCollection).not.toHaveBeenCalled();
  });
});

describe("GET /api/collection/import", () => {
  it("counts the games owned now, and those without details", async () => {
    const response = await route.GET();
    // 1 and 2, and 4 on the list; 3 was sold
    expect(await response.json()).toEqual({
      collectionId: "main",
      bggUsername: null,
      total: 3,
      withoutDetails: 2,
    });
  });
});
