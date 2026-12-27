// @vitest-environment node
// Previously owned games: what a sync marks, and what every listing then shows,
// against a real SQLite database with a fake BoardGameGeek.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { BggError } from "@/lib/bgg/errors";

vi.unmock("@/lib/prisma");

const { getCollection, getGamesDetails, getCurrentUser } = vi.hoisted(() => ({
  getCollection: vi.fn(),
  getGamesDetails: vi.fn(),
  getCurrentUser: vi.fn(),
}));
vi.mock("@/lib/bgg", () => ({ getBggClient: () => ({ getCollection, getGamesDetails }) }));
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
    sync: await import("@/lib/sync"),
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
    importRoute: await import("@/app/api/collection/import/route"),
    settings: await import("@/app/api/settings/route"),
  };
}

let dir: string;
let app: Awaited<ReturnType<typeof load>>;

/** BGG's answer: games "1".."n" except those sold; expansions come in the same list */
const owned = (...ids: (string | number)[]) => ({
  games: ids.map((id) => ({
    id: String(id),
    name: `Game ${id}`,
    yearPublished: 2000,
    isExpansion: false,
  })),
  complete: true,
});
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

async function sync(ids: (string | number)[], confirm?: string[]) {
  getCollection.mockResolvedValueOnce(owned(...ids));
  return app.sync.syncCollection("primary", confirm);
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
  getCollection.mockReset();
  getCurrentUser.mockReset().mockResolvedValue({ id: "u", role: "admin" });
  await app.prisma.gamePlay.deleteMany();
  await app.prisma.collection.deleteMany();
  await app.prisma.game.deleteMany();
  await app.prisma.collection.create({
    data: {
      id: "primary",
      name: "Mine",
      slug: "mine",
      type: "bgg_sync",
      isPrimary: true,
      bggUsername: "someone",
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

describe("sync", () => {
  it("marks games BGG no longer returns, and unmarks those that come back", async () => {
    expect(await sync([1, 2, 3])).toMatchObject({ added: 3, removed: 0 });
    await app.prisma.gamePlay.create({ data: { gameId: "2" } });

    expect(await sync([1, 3, 4])).toMatchObject({ added: 1, removed: 1, held: 0 });
    expect(await removedIds()).toEqual(["2"]);
    // Nothing is deleted
    expect(await app.prisma.game.count()).toBe(4);
    expect(await app.prisma.gamePlay.count()).toBe(1);

    // A second sync neither counts nor re-dates it
    const before = await app.prisma.collectionGame.findFirst({ where: { gameId: "2" } });
    expect(await sync([1, 3, 4])).toMatchObject({ added: 0, removed: 0 });
    const after = await app.prisma.collectionGame.findFirst({ where: { gameId: "2" } });
    expect(after?.removedAt).toEqual(before?.removedAt);

    expect(await sync([1, 2, 3, 4])).toMatchObject({ added: 1, removed: 0 });
    expect(await removedIds()).toEqual([]);
  });

  it("never touches links added by hand", async () => {
    await sync([1, 2]);
    await app.prisma.game.createMany({ data: [{ id: "50", name: "By hand" }, { id: "51", name: "Sold" }] });
    await app.prisma.collectionGame.create({ data: { collectionId: "primary", gameId: "50" } });
    await app.prisma.collectionGame.create({
      data: { collectionId: "primary", gameId: "51", removedAt: new Date() },
    });

    // 50 is missing from BGG, 51 is listed: neither changes
    await sync([1, 51]);

    expect(await removedIds()).toEqual(["2", "51"]);
    const links = await app.prisma.collectionGame.findMany({ where: { gameId: { in: ["50", "51"] } } });
    expect(links.map((l) => l.addedBy)).toEqual(["manual", "manual"]);
  });

  it.each([
    ["an empty answer", 3, 0],
    ["6 of 10 missing", 10, 4],
    ["21 of 100 missing", 100, 79],
  ])("holds back %s, adding new games as usual", async (_, have, keep) => {
    await sync(range(1, have));
    const result = await sync(keep ? [...range(1, keep), "999"] : []);

    expect(result).toMatchObject({ success: true, removed: 0, held: have - keep });
    expect(result.added).toBe(keep ? 1 : 0);
    expect(await removedIds()).toEqual([]);
    expect(await app.sync.getHeldRemovals()).toHaveLength(have - keep);
  });

  it.each([
    ["4 of 5", 5, 1],
    ["5 of 10", 10, 5],
    ["20 of 100", 100, 80],
  ])("applies %s", async (_, have, keep) => {
    await sync(range(1, have));
    expect(await sync(range(1, keep))).toMatchObject({ removed: have - keep, held: 0 });
  });

  it("marks held games once an admin confirms them, and only those", async () => {
    await sync(range(1, 20));
    await sync([]);
    const held = (await app.sync.getHeldRemovals()).map((g) => g.id);

    // One of them is back on BGG by the time of the confirmation
    expect(await sync(["1"], held)).toMatchObject({ removed: 19, held: 0 });
    expect(await removedIds()).toEqual(range(2, 20));
    expect(await app.sync.getHeldRemovals()).toEqual([]);
  });

  it("holds even one newly missing game during confirmation", async () => {
    await sync(range(1, 20));
    await sync(range(1, 10));

    expect(await sync(range(1, 9), range(11, 20))).toMatchObject({ removed: 10, held: 1 });
    expect(await removedIds()).toEqual(range(11, 20));
    expect(await app.sync.getHeldRemovals()).toMatchObject([{ id: "10" }]);
  });

  it("does not let a confirmation cover games the admin never saw", async () => {
    await sync(range(1, 20));
    await sync(range(1, 10));
    // Now BGG answers with nothing: the other 10 are held again
    expect(await sync([], range(11, 20))).toMatchObject({ removed: 10, held: 10 });
    expect(await removedIds()).toEqual(range(11, 20));
  });

  it.each(["BGG_QUEUED", "BGG_UPSTREAM", "BGG_RATE_LIMITED"] as const)(
    "changes nothing on %s",
    async (code) => {
      await sync([1, 2]);
      getCollection.mockRejectedValueOnce(new BggError(code, "no"));

      expect(await app.sync.syncCollection("primary")).toMatchObject({ success: false, removed: 0 });
      expect(await removedIds()).toEqual([]);
    }
  );

  it("runs concurrent syncs one after the other", async () => {
    await sync([1, 2, 3]);
    getCollection.mockClear();
    let release!: () => void;
    getCollection
      .mockImplementationOnce(
        () => new Promise((resolve) => (release = () => resolve(owned(1, 2))))
      )
      .mockResolvedValueOnce(owned(1, 2, 3));

    const older = app.sync.syncCollection("primary");
    await vi.waitFor(() => expect(release).toBeDefined());
    const newer = app.sync.syncCollection("primary");
    await new Promise((resolve) => setTimeout(resolve, 100));
    // The second has not even asked BGG yet
    expect(getCollection).toHaveBeenCalledTimes(1);
    release();

    expect(await older).toMatchObject({ removed: 1 });
    expect(await newer).toMatchObject({ added: 1 });
    expect(await removedIds()).toEqual([]);
  });

  it("reports the result and confirms over the API", async () => {
    await sync(range(1, 10));
    getCollection.mockResolvedValue(owned(1));
    const post = async (body: object) =>
      (await app.importRoute.POST(req("/api/collection/import", "POST", body))).json();

    expect(await post({})).toMatchObject({
      held: 9,
      message: "Sync complete: 0 added, 0 removed. Held back: 9 no longer listed on BGG, confirm in Settings",
    });
    const status = await (await app.importRoute.GET()).json();
    expect(status.heldRemovals).toHaveLength(9);

    const confirmRemovals = status.heldRemovals.map((g: { id: string }) => g.id);
    expect(await post({ confirmRemovals })).toMatchObject({
      message: "Sync complete: 0 added, 9 removed",
    });
  });

  it("adds but marks nothing from an incomplete list, and keeps what was held", async () => {
    await sync(range(1, 10));
    await sync([]);
    getCollection.mockResolvedValueOnce({ ...owned(1, 99), complete: false });

    const result = await app.sync.syncCollection("primary");

    expect(result).toMatchObject({ success: true, added: 1, removed: 0, incomplete: true });
    expect(await removedIds()).toEqual([]);
    expect(await app.sync.getHeldRemovals()).toHaveLength(10);
  });

  it("refuses to change the BGG account on an incomplete list", async () => {
    await sync([1, 2]);
    getCollection.mockResolvedValueOnce({ ...owned(9), complete: false });

    const response = await app.settings.PATCH(
      req("/api/settings", "PATCH", { bggUsername: "other" })
    );

    expect(response.status).toBe(502);
    expect(await app.prisma.collectionGame.count()).toBe(2);
    expect((await app.prisma.collection.findFirst())?.bggUsername).toBe("someone");
  });

  it("turns synced games into hand-added ones when the username is cleared", async () => {
    await sync([1, 2, 3]);
    await sync([1, 2]);
    await app.settings.PATCH(req("/api/settings", "PATCH", { bggUsername: null }));
    await app.settings.PATCH(req("/api/settings", "PATCH", { bggUsername: "other" }));

    await sync([9]);

    // 3 stays as it was: sold on the old account
    expect(await removedIds()).toEqual(["3"]);
    expect(await app.sync.getHeldRemovals()).toEqual([]);
  });

  it("leaves contributed games alone", async () => {
    await sync([1, 2]);
    const player = await app.prisma.player.create({ data: { displayName: "Sam" } });
    await app.prisma.collectionGame.updateMany({
      where: { gameId: "2" },
      data: { contributorId: player.id },
    });

    expect(await sync([1])).toMatchObject({ removed: 0, held: 0 });
  });

  describe("first time removals are tracked", () => {
    // A collection synced before removals existed
    beforeEach(async () => {
      await sync([1, 2, 3]);
      await app.prisma.collection.update({
        where: { id: "primary" },
        data: { tracksRemovals: false },
      });
    });
    const tracks = async () =>
      (await app.prisma.collection.findUnique({ where: { id: "primary" } }))?.tracksRemovals;

    it("holds even one until the admin confirms", async () => {
      expect(await sync([1, 2])).toMatchObject({ removed: 0, held: 1 });
      // Still held the next time
      expect(await sync([1, 2])).toMatchObject({ removed: 0, held: 1 });
      expect(await tracks()).toBe(false);

      expect(await sync([1, 2], ["3"])).toMatchObject({ removed: 1, held: 0 });
      expect(await tracks()).toBe(true);
      expect(await sync([1])).toMatchObject({ removed: 1 });
    });

    it("starts tracking once nothing is missing", async () => {
      await sync([1, 2, 3]);
      expect(await tracks()).toBe(true);
    });

    it("keeps held games the admin still owns, out of the sync's reach", async () => {
      await sync([1]);
      const response = await app.importRoute.POST(
        req("/api/collection/import", "POST", { keepRemovals: ["2", "3"] })
      );

      expect(await response.json()).toMatchObject({
        message: "Kept 2 games. Syncs no longer change them",
      });
      expect(await tracks()).toBe(true);
      expect(await app.sync.getHeldRemovals()).toEqual([]);
      expect(await sync([1])).toMatchObject({ removed: 0, held: 0 });
    });
  });

  it("joins an identical sync that is still waiting", async () => {
    getCollection.mockResolvedValue(owned(1));

    const results = await Promise.all([1, 2, 3].map(() => app.sync.syncCollection("primary")));

    expect(getCollection).toHaveBeenCalledTimes(1);
    expect(new Set(results).size).toBe(1);
  });

  it("claims a synced game back by hand", async () => {
    await sync([1, 2]);
    await sync([1]);
    const patch = (body: object) =>
      app.ownershipRoute.PATCH(req("/api/games/2/ownership", "PATCH", body), params({ id: "2" }));

    expect((await patch({ owned: true })).status).toBe(200);
    await sync([1]);

    expect(await removedIds()).toEqual([]);
    expect(await app.ownership.getOwnership("2")).toMatchObject({ synced: false });
  });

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
    await sync([1]);
    await app.prisma.collectionGame.updateMany({ data: { notes: "gift" } });

    expect((await remove()).status).toBe(200);

    expect(await removedIds()).toEqual(["1"]);
  });

  it("keeps a previously owned record when the BGG account changes", async () => {
    await sync([1, 2, 3]);
    await sync([2, 3]);
    await app.prisma.collectionGame.updateMany({ where: { gameId: "2" }, data: { notes: "gift" } });
    getCollection.mockResolvedValueOnce(owned(9));

    await app.settings.PATCH(req("/api/settings", "PATCH", { bggUsername: "other" }));

    const links = await app.prisma.collectionGame.findMany({ orderBy: { gameId: "asc" } });
    // 3 had no history and goes, as before; 1 and 2 stay, previously owned
    expect(links.map((l) => [l.gameId, !!l.removedAt])).toEqual([
      ["1", true],
      ["2", true],
      ["9", false],
    ]);
  });
});

describe("listings", () => {
  // Synced: 1 (kept), 2 (sold), 3 (sold, but also on the list "party")
  beforeEach(async () => {
    await sync([1, 2, 3]);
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
    await sync([1]);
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

  it("lists them for the Previously owned filter", async () => {
    const previous = await app.games.getPreviouslyOwnedGames();
    expect(previous.map((g) => [g.id, g.previouslyOwned])).toEqual([
      ["2", true],
      ["3", true],
    ]);
  });

  it("leaves them out of scraping, refreshing and duplicated lists", async () => {
    await app.scrapeActive.POST();
    const { enqueueScrapeMany } = await import("@/lib/scrape-queue");
    expect(ids(vi.mocked(enqueueScrapeMany).mock.lastCall![0])).toEqual(["1", "3"]);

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

  it("adds one back by hand, out of the sync's reach", async () => {
    const add = () =>
      app.listGames.POST(
        req("/api/collections/primary/games", "POST", { gameId: "2" }),
        params({ id: "primary" })
      );
    expect((await add()).status).toBe(200);
    expect((await add()).status).toBe(400);
    await sync([1]);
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

    it("marks a synced game too, and the next sync leaves it so", async () => {
      expect((await patch("1", { owned: false })).ownership.previouslyOwned).toBe(true);
      await sync([1]);
      expect(await removedIds()).toEqual(["1", "2", "3"]);
      expect((await patch("1", { owned: true })).ownership.previouslyOwned).toBe(false);
      expect((await patch("99", { notes: "x" })).status).toBe(404);
    });

    it.each([
      ["the list", () => app.listGames.DELETE(
        req("/api/collections/primary/games", "DELETE", { gameId: "1" }), params({ id: "primary" }))],
      ["the game", () => app.apiGame.PATCH(
        req("/api/games/1", "PATCH", { isActive: false }), params({ id: "1" }))],
    ])("keeps the mark when removed again from %s, so no sync revives it", async (_, remove) => {
      await patch("1", { owned: false });
      expect((await remove()).status).toBe(200);
      await sync([1]);
      expect(await removedIds()).toEqual(["1", "2", "3"]);
    });

    it("adds a hidden synced game: shown, claimed and queued for details", async () => {
      await app.prisma.game.updateMany({ data: { lastScraped: null } });
      const { enqueueScrapeMany } = await import("@/lib/scrape-queue");
      vi.mocked(enqueueScrapeMany).mockClear();
      const bulk = await import("@/app/api/collections/[id]/games/bulk/route");
      const response = await bulk.POST(
        req("/api/collections/primary/games/bulk", "POST", { action: "add", games: [{ gameId: "1" }] }),
        params({ id: "primary" })
      );
      expect(await response.json()).toEqual({ count: 1 });
      expect(ids(await app.games.getActiveGames())).toEqual(["1"]);
      expect(enqueueScrapeMany).toHaveBeenCalledWith([{ id: "1", name: "Game 1" }]);
    });

    it("forgets a game added by mistake, but not the game or its plays", async () => {
      const forget = async (id: string) =>
        (
          await app.ownershipRoute.DELETE(
            req(`/api/games/${id}/ownership`, "DELETE"),
            params({ id })
          )
        ).status;
      // BoardGameGeek would add it back
      expect(await forget("1")).toBe(409);
      expect(await app.ownership.getOwnership("1")).not.toBeNull();

      await patch("1", { notes: "gift" });
      await app.prisma.collectionGame.updateMany({
        where: { gameId: "1" },
        data: { addedBy: "manual" },
      });
      expect(await forget("1")).toBe(200);
      expect(await app.ownership.getOwnership("1")).toBeNull();
      expect(await app.prisma.gamePlay.count({ where: { gameId: "1" } })).toBe(1);
      expect(await forget("1")).toBe(404);
    });

    it("shows a game added by hand before it has details, a synced one after", async () => {
      await app.prisma.game.updateMany({ data: { lastScraped: null } });
      expect(ids(await app.games.getActiveGames())).toEqual([]);

      await app.listGames.POST(
        req("/api/collections/primary/games", "POST", { gameId: "77", name: "New" }),
        params({ id: "primary" })
      );
      expect(ids(await app.games.getActiveGames())).toEqual(["77"]);
      expect((await app.games.getGameCount()).active).toBe(1);
    });
  });
});
