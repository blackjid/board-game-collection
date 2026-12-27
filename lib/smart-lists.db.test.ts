// @vitest-environment node
// Smart list rules against a real SQLite database: what they select, that counts
// match it, and what the API accepts.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { createTestDb, type TestDb } from "@/test/db";

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.unmock("@/lib/prisma");
vi.mock("@/lib/auth", () => ({
  getCurrentUser,
  requireAuth: vi.fn(),
  requireCollectionManager: async () => {
    const { AuthError } = await import("@/lib/http-error");
    const user = await getCurrentUser();
    if (user?.role !== "admin") {
      throw new AuthError(user ? "Forbidden" : "Unauthorized");
    }
  },
}));

async function load() {
  return {
    collections: await import("@/lib/collections"),
    lists: await import("@/lib/smart-lists"),
    visibility: await import("@/lib/visibility"),
    create: await import("@/app/api/collections/route"),
    one: await import("@/app/api/collections/[id]/route"),
    games: await import("@/app/api/collections/[id]/games/route"),
    bulk: await import("@/app/api/collections/[id]/games/bulk/route"),
    duplicate: await import("@/app/api/collections/[id]/duplicate/route"),
    preview: await import("@/app/api/collections/preview/route"),
  };
}

let db: TestDb;
let app: Awaited<ReturnType<typeof load>>;

const admin = { id: "u", email: "u@x", name: null, role: "admin" };
const day = (date: string) => new Date(`${date}T00:00:00Z`);
const NOW = new Date("2026-05-31T12:00:00Z");

const req = (body: unknown, method = "POST") =>
  new NextRequest("http://localhost/api/collections", { method, body: JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeAll(async () => {
  db = await createTestDb();
  app = await load();
});

afterAll(async () => {
  await db.cleanup();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  getCurrentUser.mockResolvedValue(admin);
  const { prisma } = db;
  await prisma.gamePlay.deleteMany();
  await prisma.collection.deleteMany({ where: { isPrimary: false } });
  await prisma.game.deleteMany();
  const primary = await prisma.collection.findFirstOrThrow({ where: { isPrimary: true } });

  const poll = JSON.stringify([["2", 9, 1, 0], ["4+", 9, 1, 0], ["3", 1, 9, 0]]);
  const add = (
    id: string,
    game: object = {},
    link: object = {}
  ) =>
    prisma.game.create({
      data: {
        id,
        name: id,
        lastScraped: NOW,
        ...game,
        collections: { create: { collectionId: primary.id, addedAt: day("2026-01-01"), ...link } },
      },
    });

  // Play time: the longer one counts, 0 is unknown
  await add("azul", { minPlaytime: 20, maxPlaytime: 30, playerCountPoll: poll });
  await add("brass", { minPlaytime: 30, maxPlaytime: 120 }, { acquisitionDate: day("2026-04-01") });
  await add("carcassonne", { minPlaytime: 25, maxPlaytime: 0 }, { addedAt: day("2026-03-01") });
  await add("dune", { maxPlaytime: 0 });
  await add("expansion", { isExpansion: true });
  // Not on the home page: sold, not scraped, or only on a manual list
  await add("sold", { maxPlaytime: 20, playerCountPoll: poll }, { removedAt: NOW, addedAt: NOW });
  await add("unscraped", { lastScraped: null }, { addedAt: NOW });
  await prisma.game.create({
    data: {
      id: "listed",
      name: "listed",
      lastScraped: NOW,
      maxPlaytime: 20,
      collections: {
        create: { collection: { create: { name: "Party", slug: "party" } } },
      },
    },
  });

  const play = (gameId: string, date: string, expansion?: string) =>
    prisma.gamePlay.create({
      data: {
        gameId,
        playedAt: new Date(date),
        ...(expansion && { expansionsUsed: { create: { gameId: expansion } } }),
      },
    });
  // Three months before 31 May is the last day of February
  await play("azul", "2026-02-27T23:59:59Z");
  await play("brass", "2026-02-28T00:00:00Z", "expansion");
  await play("brass", "2026-01-10T12:00:00Z", "expansion");
  for (let i = 0; i < 3; i++) await play("sold", "2025-01-01T00:00:00Z");
  await play("listed", "2025-01-01T00:00:00Z");
});

const smartList = async (type: string, config: object = {}, extra: object = {}) => {
  const response = await app.create.POST(req({ name: `Smart ${type}`, rule: { type, config }, ...extra }));
  expect(response.status).toBe(200);
  return (await response.json()).collection;
};

const RULES: [string, object, string[]][] = [
  // A play with a game as an expansion is a play of it
  ["top_played", { limit: 10 }, ["brass", "expansion", "azul"]],
  ["top_played", { limit: 1 }, ["brass"]],
  ["never_played", {}, ["carcassonne", "dune", "unscraped"]],
  ["not_played_recently", { months: 3 }, ["azul"]],
  ["recently_added", { limit: 3 }, ["unscraped", "brass", "carcassonne"]],
  ["quick", { minutes: 30 }, ["azul", "carcassonne"]],
  ["best_at", { players: 2 }, ["azul"]],
  ["best_at", { players: 3 }, []],
  ["best_at", { players: 7 }, ["azul"]],
];

describe("smart list rules", () => {
  it.each(RULES)("%s %j: the list, its counts and the preview agree", async (type, config, expected) => {
    const list = await smartList(type, config);

    const page = await app.collections.getCollectionBySlug(list.slug);
    expect(page!.games.map((g) => g.id)).toEqual(expected);
    expect(page!.gameCount).toBe(expected.length);
    expect(list.gameCount).toBe(expected.length);
    const summaries = await app.collections.getCollections();
    expect(summaries.find((c) => c.id === list.id)!.gameCount).toBe(expected.length);
    const listed = await (await app.create.GET()).json();
    expect(listed.collections.find((c: { id: string }) => c.id === list.id).gameCount).toBe(expected.length);
    const one = await (await app.one.GET(req(undefined, "PUT"), params(list.id))).json();
    expect(one.collection.games.map((g: { id: string }) => g.id)).toEqual(expected);
    const preview = await (await app.preview.POST(req({ rule: { type, config } }))).json();
    expect(preview.count).toBe(expected.length);
    expect(preview.games.map((g: { id: string }) => g.id)).toEqual(expected.slice(0, 7));
  });

  it("shows anonymous visitors the home page games of a public list, and no others", async () => {
    const list = await smartList("top_played", { limit: 10 }, { isPublic: true });
    getCurrentUser.mockResolvedValue(null);

    const visibility = await app.visibility.getVisibility(null);
    const page = await app.collections.getCollectionBySlug(list.slug, visibility);

    expect(page!.games.map((g) => g.id)).toEqual(["brass", "expansion", "azul"]);
    for (const game of page!.games) expect(visibility!.ownedIds.has(game.id)).toBe(true);
    expect(visibility!.gameIds.has("listed")).toBe(false);
  });

  it("keeps a top played list stored without a limit", async () => {
    const list = await db.prisma.collection.create({
      data: { name: "Old", slug: "old", type: "automatic", autoRuleType: "top_played" },
    });
    expect((await app.collections.getCollectionWithGames(list.id))!.gameCount).toBe(3);
  });

  it.each([
    ["highest_rated", null],
    ["quick", "{not json"],
    ["quick", '{"minutes":"30"}'],
    ["top_played", '{"limit":-1}'],
    [null, null],
  ])("is empty, not broken, for a stored rule %s %s", async (autoRuleType, autoRuleConfig) => {
    const list = await db.prisma.collection.create({
      data: { name: "Bad", slug: "bad", type: "automatic", autoRuleType, autoRuleConfig },
    });
    expect((await app.collections.getCollectionWithGames(list.id))!.games).toEqual([]);
    const summaries = await app.collections.getCollections();
    expect(summaries.find((c) => c.id === list.id)!.gameCount).toBe(0);
  });

  it.each([
    ["2026-05-31", 3, "2026-02-28"],
    ["2028-05-31", 3, "2028-02-29"],
    ["2026-01-15", 2, "2025-11-15"],
  ])("counts months back from %s by %i in UTC", (now, months, expected) => {
    expect(app.lists.monthsBefore(new Date(`${now}T23:00:00Z`), months)).toEqual(day(expected));
  });
});

describe("smart list API", () => {
  it.each([
    "quick",
    { type: "highest_rated" },
    { type: "toString" },
    { type: "quick" },
    { type: "quick", config: { minutes: "30" } },
    { type: "quick", config: { minutes: 30.5 } },
    { type: "quick", config: { minutes: 4 } },
    { type: "quick", config: { minutes: 30, limit: 1 } },
    { type: "best_at", config: { players: 8 } },
    { type: "never_played", config: [] },
  ])("refuses the rule %j", async (rule) => {
    expect((await app.create.POST(req({ name: "X", rule }))).status).toBe(400);
    expect((await app.preview.POST(req({ rule }))).status).toBe(400);
    expect(await db.prisma.collection.count({ where: { type: "automatic" } })).toBe(0);
  });

  it("changes a smart list's rule, and only a smart list's", async () => {
    const list = await smartList("quick", { minutes: 30 });
    const rule = { type: "never_played", config: {} };

    const response = await app.one.PATCH(req({ rule }, "PATCH"), params(list.id));
    expect((await response.json()).collection.gameCount).toBe(3);
    expect(await db.prisma.collection.findUnique({ where: { id: list.id } })).toMatchObject({
      autoRuleType: "never_played",
      autoRuleConfig: "{}",
    });

    const party = await db.prisma.collection.findUniqueOrThrow({ where: { slug: "party" } });
    expect((await app.one.PATCH(req({ rule }, "PATCH"), params(party.id))).status).toBe(400);
  });

  it("refuses to add, remove or copy single games", async () => {
    const list = await smartList("quick", { minutes: 30 });
    const id = params(list.id);
    const statuses = [
      await app.games.POST(req({ gameId: "dune" }), id),
      await app.games.PATCH(req({ gameId: "azul" }, "PATCH"), id),
      await app.games.DELETE(req({ gameId: "azul" }, "DELETE"), id),
      await app.bulk.POST(req({ action: "add", games: [{ gameId: "dune" }] }), id),
      await app.bulk.POST(req({ action: "remove", games: [{ gameId: "azul" }] }), id),
      await app.duplicate.POST(req({ name: "Copy" }), id),
    ].map((r) => r.status);

    expect(statuses).toEqual([400, 400, 400, 400, 400, 400]);
    expect(await db.prisma.collectionGame.count({ where: { collectionId: list.id } })).toBe(0);
  });

  it.each([
    ["anonymous", null, 401],
    ["user", { ...admin, role: "user" }, 403],
  ])("is closed to a %s caller", async (_, user, status) => {
    getCurrentUser.mockResolvedValue(user);
    const rule = { type: "quick", config: { minutes: 30 } };
    expect((await app.create.POST(req({ name: "X", rule }))).status).toBe(status);
    expect((await app.preview.POST(req({ rule }))).status).toBe(status);
  });
});

it("names the lists a game is in, smart ones included", async () => {
  await db.prisma.collection.create({
    data: { name: "Short", slug: "short", type: "automatic", autoRuleType: "quick", autoRuleConfig: '{"minutes":30}' },
  });

  expect(await app.collections.getListsOfGame("azul")).toEqual([{ name: "Short", slug: "short" }]);
  // The primary collection is not a list, and "brass" is too long for "Short"
  expect(await app.collections.getListsOfGame("brass")).toEqual([]);
  expect(await app.collections.getListsOfGame("listed")).toEqual([{ name: "Party", slug: "party" }]);

  const sam = await db.prisma.player.create({ data: { displayName: "Sam" } });
  await db.prisma.collectionGame.updateMany({ where: { gameId: "listed" }, data: { contributorId: sam.id } });
  expect(await app.collections.getListsOfGame("listed")).toEqual([
    { name: "Party", slug: "party", contributor: "Sam" },
  ]);
});
