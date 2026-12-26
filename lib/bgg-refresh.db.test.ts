// @vitest-environment node
// Which games the rolling refresh picks, and what it leaves alone, against SQLite.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { BggError } from "@/lib/bgg/errors";

vi.unmock("@/lib/prisma");

const { getGamesDetails, getCollection } = vi.hoisted(() => ({
  getGamesDetails: vi.fn(),
  getCollection: vi.fn(),
}));
vi.mock("@/lib/bgg", () => ({ getBggClient: () => ({ getGamesDetails, getCollection }) }));

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");

/** BGG's answer for a game about which it now says almost nothing */
const bare = (id: string) => ({
  id,
  name: `New ${id}`,
  yearPublished: null,
  description: null,
  image: null,
  thumbnail: null,
  rating: null,
  minPlayers: null,
  maxPlayers: null,
  minPlaytime: null,
  maxPlaytime: null,
  minAge: null,
  categories: [],
  mechanics: [],
  isExpansion: false,
  baseGameIds: [],
  expansionIds: [],
  numRatings: null,
  bggRank: null,
  weight: null,
  designers: [],
  galleryImages: [],
  playerCountPoll: null,
});

describe("rolling refresh against a real database", () => {
  let dir: string;
  let prisma: typeof import("./prisma").default;
  let refresh: typeof import("./bgg-refresh");
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const asked = () => getGamesDetails.mock.calls.map(([ids]) => ids);

  const addGame = (id: string, age: number | null, { inCollection = true } = {}) =>
    prisma.game.create({
      data: {
        id,
        name: `Old ${id}`,
        lastScraped: age === null ? null : daysAgo(age),
        ...(inCollection && { collections: { create: { collectionId: "c" } } }),
      },
    });

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "refresh-db-"));
    const url = `file:${path.join(dir, "test.db")}`;
    const db = await new PrismaLibSql({ url }).connect();
    for (const name of readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort()) {
      await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
    await db.dispose();
    vi.stubEnv("DATABASE_URL", url);
    prisma = (await import("./prisma")).default;
  });

  beforeEach(async () => {
    vi.stubEnv("BGG_TOKEN", "token");
    vi.stubEnv("BGG_REFRESH_DAYS", "");
    getGamesDetails.mockReset().mockImplementation(async (ids: string[]) => ids.map(bare));
    // Fresh module state (the batch size and the games set aside)
    vi.resetModules();
    refresh = await import("./bgg-refresh");
    await prisma.scrapeJob.deleteMany();
    await prisma.game.deleteMany();
    await prisma.collection.deleteMany();
    await prisma.collection.create({ data: { id: "c", name: "C", isPrimary: true } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const lastScraped = async (id: string) =>
    (await prisma.game.findUniqueOrThrow({ where: { id } })).lastScraped!;
  const unreadable = () => new BggError("BGG_UPSTREAM", "unreadable", undefined, true);

  afterAll(async () => {
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("takes the twenty scraped longest ago, among collected games that are old enough", async () => {
    for (let i = 1; i <= 22; i++) await addGame(String(i), 40 + i);
    await addGame("100", 5); // recent
    await addGame("101", null); // never scraped: the queue's business
    await addGame("102", 400, { inCollection: false });

    expect(await refresh.refreshStaleGames()).toBe(20);

    expect(asked()).toEqual([Array.from({ length: 20 }, (_, i) => String(22 - i))]);
  });

  it("keeps the user's choices and the data BGG no longer sends", async () => {
    await addGame("1", 40);
    const kept = {
      description: "Long text",
      categories: '["Economic"]',
      rating: 7.5,
      availableImages: '["a.jpg","b.jpg"]',
      selectedThumbnail: "b.jpg",
      componentImages: '["c.jpg"]',
      playerCountPoll: '[["2",5,1,0]]',
    };
    await prisma.game.update({ where: { id: "1" }, data: kept });

    await refresh.refreshStaleGames();

    const game = await prisma.game.findUniqueOrThrow({ where: { id: "1" } });
    expect(game).toMatchObject({ ...kept, name: "Old 1" });
    expect(game.lastScraped! > daysAgo(1)).toBe(true);
  });

  it("sets a game BGG does not return aside for a day, without claiming it was scraped", async () => {
    await addGame("1", 50);
    await addGame("2", 40);
    const before = await lastScraped("1");
    getGamesDetails.mockImplementation(async (ids: string[]) =>
      ids.filter((id) => id !== "1").map(bare)
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await refresh.refreshStaleGames()).toBe(1);
    await addGame("3", 40);
    expect(await refresh.refreshStaleGames()).toBe(1); // not held up
    expect(asked()).toEqual([["1", "2"], ["3"]]);
    expect(await lastScraped("1")).toEqual(before);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 25 * 60 * 60 * 1000 });
    await expect(refresh.refreshStaleGames()).rejects.toThrow("no data");
    expect(asked()[2]).toEqual(["1"]);
  });

  it("leaves lastScraped alone when the game cannot be saved", async () => {
    await addGame("1", 40);
    const before = await lastScraped("1");
    vi.spyOn(prisma.game, "update").mockRejectedValueOnce(new Error("disk full"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await refresh.refreshStaleGames()).toBe(0);

    expect(await lastScraped("1")).toEqual(before);
  });

  it("works its way round a game that breaks the whole request", async () => {
    for (const [id, age] of [["1", 50], ["2", 45], ["3", 40]] as const) await addGame(id, age);
    getGamesDetails.mockImplementation(async (ids: string[]) => {
      if (ids.includes("1")) throw unreadable();
      return ids.map(bare);
    });

    // All three, then the oldest alone, which is then set aside
    await expect(refresh.refreshStaleGames()).rejects.toThrow("unreadable");
    await expect(refresh.refreshStaleGames()).rejects.toThrow("unreadable");
    expect(await refresh.refreshStaleGames()).toBe(2);
    expect(asked()).toEqual([["1", "2", "3"], ["1"], ["2", "3"]]);
  });

  it.each([
    ["a network or server error", new BggError("BGG_UPSTREAM", "Could not reach it")],
    ["a rate limit", new BggError("BGG_RATE_LIMITED", "slow down")],
  ])("asks for the same games again after %s", async (_, error) => {
    for (const id of ["1", "2", "3"]) await addGame(id, 40);
    getGamesDetails.mockRejectedValue(error);

    for (let i = 0; i < 3; i++) await expect(refresh.refreshStaleGames()).rejects.toThrow();

    expect(asked().map((ids) => ids.length)).toEqual([3, 3, 3]);
  });

  it("does nothing while a sync is running", async () => {
    await addGame("1", 40);
    await prisma.collection.update({ where: { id: "c" }, data: { bggUsername: "u" } });
    let answer!: (collection: { games: never[]; complete: boolean }) => void;
    getCollection.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { syncCollection } = await import("./sync");

    const sync = syncCollection("c");
    await vi.waitFor(() => expect(getCollection).toHaveBeenCalled());
    expect(await refresh.refreshStaleGames()).toBe(0);
    expect(getGamesDetails).not.toHaveBeenCalled();

    answer({ games: [], complete: true });
    await sync;
    expect(await refresh.refreshStaleGames()).toBe(1);
  });

  it.each([
    ["no token", () => vi.stubEnv("BGG_TOKEN", "")],
    ["turned off", () => vi.stubEnv("BGG_REFRESH_DAYS", "0")],
    ["a typo in the setting", () => vi.stubEnv("BGG_REFRESH_DAYS", "off")],
    [
      "jobs waiting in the queue",
      () => prisma.scrapeJob.create({ data: { gameId: "1", gameName: "A" } }),
    ],
  ])("does nothing with %s", async (_, arrange) => {
    await addGame("1", 40);
    await arrange();

    expect(await refresh.refreshStaleGames()).toBe(0);
    expect(getGamesDetails).not.toHaveBeenCalled();
  });
});
