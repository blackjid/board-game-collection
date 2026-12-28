// @vitest-environment node
// Previously owned games: how one becomes that, and what every listing then
// shows, against a real SQLite database.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { toListGames } from "@/lib/game-data";

vi.unmock("@/lib/prisma");

const { getGamesDetails, getCurrentUser } = vi.hoisted(() => ({
  getGamesDetails: vi.fn(),
  getCurrentUser: vi.fn(),
}));
vi.mock("@/lib/bgg", () => ({ getBggClient: () => ({ getGamesDetails }) }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser,
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  requireCollectionManager: vi.fn(),
}));
vi.mock("@/lib/scrape-queue", () => ({
  enqueueScrape: vi.fn(),
  enqueueScrapeMany: vi.fn(async () => []),
  getQueueStatus: vi.fn(async () => ({ isProcessing: false, pendingCount: 0 })),
  isQueueBusy: vi.fn(async () => false),
}));

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");
const NEW_MIGRATION = "20261226160000_previously_owned";
const migrations = () => readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort();
const script = (name: string) =>
  readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8");

async function load() {
  return {
    prisma: (await import("@/lib/prisma")).default,
    games: await import("@/lib/games"),
    collectionQueries: await import("@/lib/collections"),
    stats: await import("@/lib/stats"),
    visibility: await import("@/lib/visibility"),
    ownership: await import("@/lib/ownership"),
    refresh: await import("@/lib/bgg-refresh"),
    pick: await import("@/app/api/pick/route"),
    listPick: await import("@/app/api/lists/[slug]/pick/route"),
    apiGames: await import("@/app/api/games/route"),
    apiGame: await import("@/app/api/games/[id]/route"),
    ownershipRoute: await import("@/app/api/games/[id]/ownership/route"),
    collections: await import("@/app/api/collections/route"),
    collection: await import("@/app/api/collections/[id]/route"),
    listGames: await import("@/app/api/collections/[id]/games/route"),
    duplicate: await import("@/app/api/collections/[id]/duplicate/route"),
    scrapeActive: await import("@/app/api/games/scrape-active/route"),
  };
}

let dir: string;
let app: Awaited<ReturnType<typeof load>>;

/** Makes these the games owned now; any other game had before is previously owned */
async function own(...ids: number[]) {
  for (const id of ids.map(String)) {
    const link = { collectionId: "primary", gameId: id };
    await app.prisma.game.upsert({
      where: { id },
      create: { id, name: `Game ${id}`, yearPublished: 2000 },
      update: {},
    });
    await app.prisma.collectionGame.upsert({
      where: { collectionId_gameId: link },
      create: link,
      update: { removedAt: null },
    });
  }
  await app.prisma.collectionGame.updateMany({
    where: { collectionId: "primary", removedAt: null, gameId: { notIn: ids.map(String) } },
    data: { removedAt: new Date() },
  });
}

const removedIds = async (collectionId = "primary") =>
  (
    await app.prisma.collectionGame.findMany({
      where: { collectionId, removedAt: { not: null } },
    })
  )
    .map((l) => l.gameId)
    .sort((a, b) => Number(a) - Number(b));

const req = (url: string, method = "GET", body?: object) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    ...(body && { body: JSON.stringify(body) }),
  });
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });
const ids = (games: { id: string }[]) => games.map((g) => g.id).sort();

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "owned-db-"));
  const url = `file:${path.join(dir, "test.db")}`;
  const db = await new PrismaLibSql({ url }).connect();
  for (const name of migrations()) await db.executeScript(script(name));
  await db.dispose();
  vi.stubEnv("DATABASE_URL", url);
  app = await load();
});

beforeEach(async () => {
  getCurrentUser.mockReset().mockResolvedValue({ id: "u", role: "admin" });
  await app.prisma.gamePlay.deleteMany();
  await app.prisma.collection.deleteMany();
  await app.prisma.game.deleteMany();
  await app.prisma.collection.create({
    data: {
      id: "primary",
      name: "Mine",
      slug: "mine",
      isPrimary: true,
    },
  });
});

afterAll(async () => {
  await app.prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe("migration", () => {
  it("keeps existing links, which all stay owned", async () => {
    const db = await new PrismaLibSql({ url: `file:${path.join(dir, "old.db")}` }).connect();
    for (const name of migrations().filter((m) => m < NEW_MIGRATION)) {
      await db.executeScript(script(name));
    }
    await db.executeScript(`
      INSERT INTO Collection(id,name,updatedAt) VALUES('c','C',0);
      INSERT INTO Game(id,name,updatedAt) VALUES('1','One',0);
      INSERT INTO CollectionGame(id,collectionId,gameId,addedBy) VALUES('l','c','1','sync');
    `);
    await db.executeScript(script(NEW_MIGRATION));
    const { rows } = await db.queryRaw({
      sql: "SELECT id, addedBy, removedAt, acquisitionDate, notes FROM CollectionGame",
      args: [],
      argTypes: [],
    });
    expect(rows).toEqual([["l", "sync", null, null, null]]);
    await db.dispose();
  });
});

describe("removing by hand", () => {
  it.each([
    [
      "the list",
      () =>
        app.listGames.DELETE(
          req("/api/collections/primary/games", "DELETE", { gameId: "1" }),
          params({ id: "primary" })
        ),
    ],
    [
      "the game",
      () =>
        app.apiGame.PATCH(req("/api/games/1", "PATCH", { isActive: false }), params({ id: "1" })),
    ],
  ])("keeps a record with notes when removed by hand from %s", async (_, remove) => {
    await own(1);
    await app.prisma.collectionGame.updateMany({ data: { notes: "gift" } });

    expect((await remove()).status).toBe(200);

    expect(await removedIds()).toEqual(["1"]);
  });
});

describe("listings", () => {
  // Owned: 1 (kept), 2 (sold), 3 (sold, but also on the list "party")
  beforeEach(async () => {
    await own(1, 2, 3);
    await app.prisma.game.updateMany({ data: { lastScraped: new Date(0) } });
    await app.prisma.collection.create({
      data: {
        id: "party",
        name: "Party",
        slug: "party",
        isPublic: true,
        games: { create: { gameId: "3" } },
      },
    });
    await app.prisma.collection.create({
      data: {
        id: "top",
        name: "Top",
        slug: "top",
        type: "automatic",
        autoRuleType: "top_played",
        isPublic: true,
      },
    });
    for (const gameId of ["1", "2", "2", "3"]) await app.prisma.gamePlay.create({ data: { gameId } });
    await own(1);
  });

  it.each([
    ["signed in", { id: "u", role: "admin" }],
    ["anonymous", null],
  ])("leaves them out for a %s viewer", async (_, user) => {
    getCurrentUser.mockResolvedValue(user);
    const visibility = await app.visibility.getVisibility(user);

    // Home list, its count and the picker's "owned"
    expect(ids(await app.games.getActiveGames(visibility))).toEqual(["1"]);
    expect((await app.games.getGameCount(visibility)).active).toBe(1);
    const pick = await (await app.pick.GET()).json();
    expect(ids(pick.games)).toEqual(["1", "3"]);
    expect(pick.games.find((g: { id: string }) => g.id === "3").owned).toBe(false);

    // Lists: the manual one keeps 3; top played lists only what is still owned
    const listPick = async (slug: string) =>
      ids(
        (await (await app.listPick.GET(req(`/api/lists/${slug}/pick`), params({ slug }))).json()).games
      );
    expect(await listPick("mine")).toEqual(["1"]);
    expect(await listPick("party")).toEqual(["3"]);
    expect(await listPick("top")).toEqual(["1"]);
    expect((await app.collectionQueries.getCollectionBySlug("mine", visibility))?.gameCount).toBe(1);
    expect((await app.collectionQueries.getCollectionWithGames("primary", visibility))?.games).toHaveLength(1);

    // Counts and previews
    const summaries = await app.collectionQueries.getCollections();
    expect(Object.fromEntries(summaries.map((c) => [c.id, c.gameCount]))).toEqual({
      primary: 1,
      party: 1,
      top: 1,
    });
    const list = await (await app.collections.GET()).json();
    expect(list.collections.find((c: { id: string }) => c.id === "primary").gameCount).toBe(1);
    const one = await (
      await app.collection.GET(req("/api/collections/primary"), params({ id: "primary" }))
    ).json();
    expect(ids(one.collection.games)).toEqual(["1"]);

    const active = await (await app.apiGames.GET(req("/api/games?active=true"))).json();
    expect(ids(active.games)).toEqual(["1"]);
    expect((await app.stats.getStats()).neverPlayed).toEqual([]);
  });

  it("does not widen or keep listing them for anonymous visitors", async () => {
    getCurrentUser.mockResolvedValue(null);
    const all = await (await app.apiGames.GET(req("/api/games"))).json();
    expect(ids(all.games)).toEqual(["1", "3"]);
  });

  it("tells anonymous visitors nothing about what was sold", async () => {
    // 2 (sold) expands 1; 1 also expands 2
    await app.prisma.game.update({ where: { id: "2" }, data: { isExpansion: true } });
    await app.prisma.gameRelationship.createMany({
      data: [
        { fromGameId: "2", toGameId: "1", type: "expands" },
        { fromGameId: "1", toGameId: "2", type: "requires" },
      ],
    });
    await app.prisma.collectionGame.updateMany({
      where: { gameId: "2" },
      data: { notes: "PRIVATE", acquisitionDate: new Date("2020-05-06") },
    });
    getCurrentUser.mockResolvedValue(null);
    const visibility = await app.visibility.getVisibility(null);
    const get = async (id: string) =>
      (await app.apiGame.GET(req(`/api/games/${id}`), params({ id }))).json();

    const base = await app.games.getGameById("1", visibility);
    expect([base?.expansions, base?.requiredGames]).toEqual([[], []]);
    expect((await get("1")).game.expansions).toEqual([]);
    expect((await app.games.getActiveGames(visibility))[0].requiredGames).toEqual([]);
    // The sold game's own page opens, with nothing private on it
    const page = JSON.stringify([await get("2"), await app.games.getGameById("2", visibility)]);
    expect(page).toContain("Game 2");
    for (const secret of ["PRIVATE", "2020-05-06", "notes", "removedAt", "acquisitionDate"]) {
      expect(page).not.toContain(secret);
    }
  });

  it("offers sold expansions to signed-in viewers, marked", async () => {
    await app.prisma.gameRelationship.create({
      data: { fromGameId: "2", toGameId: "1", type: "expands" },
    });

    const { game } = await (
      await app.apiGame.GET(req("/api/games/1"), params({ id: "1" }))
    ).json();

    expect(game.expansions).toMatchObject([
      { id: "2", inCollection: false, previouslyOwned: true },
    ]);
    expect(await app.ownership.getOwnership("2")).toMatchObject({ previouslyOwned: true });
    expect(await app.prisma.gamePlay.count({ where: { gameId: "2" } })).toBe(2);
  });

  it("marks them on hand-made lists, for signed-in viewers only", async () => {
    await app.prisma.game.create({ data: { id: "4", name: "Never owned", lastScraped: new Date(0) } });
    await app.prisma.collectionGame.createMany({
      data: ["1", "4"].map((gameId) => ({ collectionId: "party", gameId })),
    });
    const party = async (user: object | null) => {
      const list = await app.collectionQueries.getCollectionBySlug(
        "party",
        await app.visibility.getVisibility(user as never)
      );
      const state = list!.games
        .map((g) => [g.id, g.isInPrimaryCollection, g.previouslyOwned])
        .sort();
      return { count: list!.gameCount, state, sent: JSON.stringify(toListGames(list!.games)) };
    };

    const member = await party({ id: "u", role: "user" });
    expect(member.count).toBe(3);
    expect(member.state).toEqual([
      ["1", true, undefined],
      ["3", false, true],
      ["4", false, undefined],
    ]);
    expect(member.sent).toContain("previouslyOwned");

    const visitor = await party(null);
    expect(visitor.count).toBe(3);
    expect(visitor.sent).not.toContain("previouslyOwned");
  });

  it("lists them for the Previously owned filter", async () => {
    const previous = await app.games.getPreviouslyOwnedGames();
    expect(previous.map((g) => [g.id, g.previouslyOwned])).toEqual([
      ["2", true],
      ["3", true],
    ]);
  });

  it("leaves them out of scraping, refreshing and duplicated lists", async () => {
    await app.prisma.game.updateMany({ data: { lastScraped: null } });
    await app.scrapeActive.POST();
    const { enqueueScrapeMany } = await import("@/lib/scrape-queue");
    expect(ids(vi.mocked(enqueueScrapeMany).mock.lastCall![0])).toEqual(["1", "3"]);
    await app.prisma.game.updateMany({ data: { lastScraped: new Date(0) } });

    await app.prisma.collectionGame.deleteMany({ where: { collectionId: "party" } });
    vi.stubEnv("BGG_TOKEN", "token");
    getGamesDetails.mockResolvedValue([]);
    await app.refresh.refreshStaleGames().catch(() => {});
    expect(getGamesDetails.mock.lastCall![0]).toEqual(["1"]);

    const copy = await (
      await app.duplicate.POST(
        req("/api/collections/primary/duplicate", "POST", { name: "Copy" }),
        params({ id: "primary" })
      )
    ).json();
    expect(copy.gamesAdded).toBe(1);
  });

  it("adds one back", async () => {
    const add = () =>
      app.listGames.POST(
        req("/api/collections/primary/games", "POST", { gameId: "2" }),
        params({ id: "primary" })
      );
    expect((await add()).status).toBe(200);
    expect((await add()).status).toBe(400);
    expect(await removedIds()).toEqual(["3"]);
  });

  describe("by hand", () => {
    const patch = async (id: string, body: object) => {
      const response = await app.ownershipRoute.PATCH(
        req(`/api/games/${id}/ownership`, "PATCH", body),
        params({ id })
      );
      return { status: response.status, ...(await response.json()) };
    };

    it("saves the date as a calendar day, and notes", async () => {
      expect(await patch("1", { acquisitionDate: "2024-03-01", notes: " gift " })).toMatchObject({
        ownership: { acquisitionDate: "2024-03-01", notes: "gift" },
      });
      expect((await patch("1", { acquisitionDate: "2024-02-30" })).status).toBe(400);
      expect((await patch("1", { acquisitionDate: null })).ownership.acquisitionDate).toBeNull();
    });

    it("marks a game no longer owned, and owned again", async () => {
      expect((await patch("1", { owned: false })).ownership.previouslyOwned).toBe(true);
      expect(await removedIds()).toEqual(["1", "2", "3"]);
      expect((await patch("1", { owned: true })).ownership.previouslyOwned).toBe(false);
      expect((await patch("99", { notes: "x" })).status).toBe(404);
    });

    it.each([
      ["the list", () => app.listGames.DELETE(
        req("/api/collections/primary/games", "DELETE", { gameId: "1" }), params({ id: "primary" }))],
      ["the game", () => app.apiGame.PATCH(
        req("/api/games/1", "PATCH", { isActive: false }), params({ id: "1" }))],
    ])("keeps the mark when removed again from %s", async (_, remove) => {
      await patch("1", { owned: false });
      expect((await remove()).status).toBe(200);
      expect(await removedIds()).toEqual(["1", "2", "3"]);
    });

    it("shows a game before it has details, however it was added", async () => {
      await app.prisma.game.updateMany({ data: { lastScraped: null } });
      // As older versions stored what they imported
      await app.prisma.collectionGame.updateMany({ data: { addedBy: "sync" } });

      expect(ids(await app.games.getActiveGames())).toEqual(["1"]);
      expect((await app.games.getGameCount()).active).toBe(1);
      expect(ids(await app.games.getPreviouslyOwnedGames())).toEqual(["2", "3"]);
    });
  });
});
