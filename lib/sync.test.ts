import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import prisma from "@/lib/prisma";
import { BggError } from "@/lib/bgg/errors";
import {
  isSyncDue,
  getSettings,
  getBggUsername,
  stripHtml,
  ensurePrimaryCollection,
  syncCollection,
  scrapeGames,
  performSyncWithAutoScrape,
} from "./sync";

// Mock the Prisma client
vi.mock("@/lib/prisma", () => ({
  default: {
    collection: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    game: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    collectionGame: {
      findMany: vi.fn(async () => []),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    syncLog: {
      create: vi.fn(),
    },
    gameRelationship: {
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
      upsert: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

// Mock the BGG client
const mockBggClient = {
  clientType: "xmlapi2" as const,
  getCollection: vi.fn(),
  getGameDetails: vi.fn(),
  getGamesDetails: vi.fn(),
  search: vi.fn(),
  getHotGames: vi.fn(),
};

vi.mock("@/lib/bgg", () => ({
  getBggClient: () => mockBggClient,
}));

// Mock scrape-queue
vi.mock("./scrape-queue", () => ({
  enqueueScrapeMany: vi.fn(),
}));

describe("lib/sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
    // The username check inside the import transaction
    vi.mocked(prisma.collection.findUnique).mockResolvedValue({
      bggUsername: "testuser",
    } as never);
    // Interactive transactions run against the same mocks
    vi.mocked(prisma.$transaction).mockImplementation(((run: (tx: typeof prisma) => unknown) =>
      run(prisma)) as never);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  // ============================================================================
  // Test fixtures
  // ============================================================================

  const mockPrimaryCollection = {
    id: "col-1",
    name: "My Collection",
    type: "bgg_sync",
    isPrimary: true,
    bggUsername: "testuser",
    syncSchedule: "daily",
    autoScrapeNewGames: true,
    lastSyncedAt: new Date("2025-01-01"),
    lastAttemptAt: null as Date | null,
    syncFailureCount: 0,
    nextAttemptAt: null as Date | null,
    slug: null,
    description: null,
    isPublic: false,
    shareToken: null,
    autoRuleType: null,
    autoRuleConfig: null,
    heldRemovals: null,
    tracksRemovals: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  // ============================================================================
  // stripHtml tests
  // ============================================================================

  describe("stripHtml", () => {
    it("should strip HTML tags and normalize whitespace", () => {
      const input = "<p>Hello <strong>World</strong></p>  Multiple   spaces";
      const output = stripHtml(input);
      expect(output).toBe("Hello World Multiple spaces");
    });

    it("should handle empty strings", () => {
      expect(stripHtml("")).toBe("");
    });

    it("should handle plain text without HTML", () => {
      const input = "Just plain text";
      const output = stripHtml(input);
      expect(output).toBe("Just plain text");
    });
  });

  // ============================================================================
  // ensurePrimaryCollection tests
  // ============================================================================

  describe("ensurePrimaryCollection", () => {
    it("should return existing primary collection", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(
        mockPrimaryCollection
      );

      const collection = await ensurePrimaryCollection();

      expect(collection).toEqual(mockPrimaryCollection);
      expect(prisma.collection.create).not.toHaveBeenCalled();
    });

    it("should create primary collection if none exists", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.collection.create).mockResolvedValue(
        mockPrimaryCollection
      );

      const collection = await ensurePrimaryCollection();

      expect(prisma.collection.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            isPrimary: true,
            type: "manual",
          }),
        })
      );
      expect(collection).toEqual(mockPrimaryCollection);
    });

    it("uses the winner of a concurrent primary creation", async () => {
      vi.mocked(prisma.collection.findFirst)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(mockPrimaryCollection);
      vi.mocked(prisma.collection.create).mockRejectedValueOnce({ code: "P2002" });

      await expect(ensurePrimaryCollection()).resolves.toEqual(mockPrimaryCollection);
    });
  });

  // ============================================================================
  // getBggUsername tests
  // ============================================================================

  describe("getBggUsername", () => {
    it("should return the BGG username from primary collection", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(
        mockPrimaryCollection
      );

      const username = await getBggUsername();

      expect(username).toBe("testuser");
    });

    it("should return empty string if no username set", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        bggUsername: null,
      });

      const username = await getBggUsername();

      expect(username).toBe("");
    });
  });

  // ============================================================================
  // getSettings tests
  // ============================================================================

  describe("getSettings", () => {
    it("should return settings from primary collection", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(
        mockPrimaryCollection
      );

      const settings = await getSettings();

      expect(settings).toEqual({
        id: "col-1",
        bggUsername: "testuser",
        collectionName: "My Collection",
        syncSchedule: "daily",
        autoScrapeNewGames: true,
        lastScheduledSync: mockPrimaryCollection.lastSyncedAt,
      });
    });
  });

  // ============================================================================
  // isSyncDue tests
  // ============================================================================

  describe("isSyncDue", () => {
    it("should return false for manual schedule", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        syncSchedule: "manual",
      });

      const isDue = await isSyncDue();
      expect(isDue).toBe(false);
    });

    it("should return true when never synced with daily schedule", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        syncSchedule: "daily",
        lastSyncedAt: null,
      });

      const isDue = await isSyncDue();
      expect(isDue).toBe(true);
    });

    it("should return true for daily when last sync was 25 hours ago", async () => {
      const yesterday = new Date();
      yesterday.setHours(yesterday.getHours() - 25);

      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        syncSchedule: "daily",
        lastSyncedAt: yesterday,
      });

      const isDue = await isSyncDue();
      expect(isDue).toBe(true);
    });
  });

  // ============================================================================
  // syncCollection tests
  // ============================================================================

  describe("syncCollection", () => {
    it("should return error if no BGG username configured", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        bggUsername: null,
      });

      const result = await syncCollection();

      expect(result.success).toBe(false);
      expect(result.error).toContain("No BGG username");
    });

    it("should sync games from BGG", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(
        mockPrimaryCollection
      );

      // Mock BGG client to return games
      mockBggClient.getCollection.mockResolvedValue({ games: [
        { id: "1", name: "Game 1", yearPublished: 2020, isExpansion: false },
        { id: "2", name: "Game 2", yearPublished: 2021, isExpansion: true },
      ], complete: true });

      // Mock DB responses
      vi.mocked(prisma.game.findUnique).mockResolvedValue(null); // Game doesn't exist
      vi.mocked(prisma.collectionGame.findUnique).mockResolvedValue(null); // Link doesn't exist

      const result = await syncCollection();

      expect(result.success).toBe(true);
      expect(result.total).toBe(2);
      expect(result.created).toBe(2);
      expect(prisma.game.create).toHaveBeenCalledTimes(2);
      expect(prisma.collectionGame.create).toHaveBeenCalledTimes(2);
      expect(prisma.syncLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "success", gamesFound: 2 }),
        })
      );
    });

    it("should update existing games only if changed", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(
        mockPrimaryCollection
      );

      mockBggClient.getCollection.mockResolvedValue({ games: [
        { id: "1", name: "Game 1 Updated", yearPublished: 2020, isExpansion: false },
      ], complete: true });

      // Mock DB: Game exists with different name
      vi.mocked(prisma.game.findUnique).mockResolvedValue({
        id: "1",
        name: "Game 1",
        yearPublished: 2020,
        isExpansion: false,
      } as Awaited<ReturnType<typeof prisma.game.findUnique>>);

      // Link exists
      vi.mocked(prisma.collectionGame.findUnique).mockResolvedValue(
        {} as Awaited<ReturnType<typeof prisma.collectionGame.findUnique>>
      );

      const result = await syncCollection();

      expect(result.success).toBe(true);
      expect(result.updated).toBe(1);
      expect(prisma.game.update).toHaveBeenCalled();
    });

    it("should handle sync failures gracefully", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(
        mockPrimaryCollection
      );

      mockBggClient.getCollection.mockRejectedValue(new Error("Network error"));

      const result = await syncCollection();

      expect(result.success).toBe(false);
      expect(result.error).toContain("Network error");
      expect(prisma.syncLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "failed" }),
        })
      );
    });
  });

  // ============================================================================
  // Failed syncs and scheduler backoff
  // ============================================================================

  describe("existing links", () => {
    const existing = { id: "1", name: "A", yearPublished: 2020 };

    beforeEach(() => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(mockPrimaryCollection);
      mockBggClient.getCollection.mockResolvedValue({ games: [{ ...existing, isExpansion: false }], complete: true });
      vi.mocked(prisma.game.findUnique).mockResolvedValue(existing as never);
    });

    it("never turns a manual link into a synced one", async () => {
      vi.mocked(prisma.collectionGame.findUnique).mockResolvedValue({
        id: "link-1",
        addedBy: "manual",
        contributorId: null,
      } as never);

      await syncCollection();

      expect(prisma.collectionGame.update).not.toHaveBeenCalled();
    });

    it("imports nothing if the username changed while fetching", async () => {
      vi.mocked(prisma.collection.findUnique).mockResolvedValue({
        bggUsername: "someoneelse",
      } as never);

      const result = await syncCollection();

      expect(result.success).toBe(false);
      expect(prisma.collectionGame.create).not.toHaveBeenCalled();
      expect(prisma.syncLog.create).not.toHaveBeenCalled();
    });
  });

  describe("sync and isExpansion", () => {
    it("never overwrites isExpansion on an existing game", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(mockPrimaryCollection);
      mockBggClient.getCollection.mockResolvedValue({ games: [
        { id: "1", name: "Renamed", yearPublished: 2020, isExpansion: false },
      ], complete: true });
      vi.mocked(prisma.game.findUnique).mockResolvedValue({
        id: "1",
        name: "Old",
        yearPublished: 2020,
        isExpansion: true,
      } as never);

      await syncCollection();

      expect(prisma.game.update).toHaveBeenCalledWith({
        where: { id: "1" },
        data: { name: "Renamed", yearPublished: 2020 },
      });
    });
  });

  describe("failed syncs", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("logs the reason and does not advance lastSyncedAt", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(mockPrimaryCollection);
      mockBggClient.getCollection.mockRejectedValue(
        new BggError("BGG_QUEUED", "still preparing")
      );

      const result = await syncCollection();

      expect(result).toMatchObject({
        success: false,
        errorCode: "BGG_QUEUED",
        error: "still preparing",
      });
      expect(prisma.syncLog.create).toHaveBeenCalledWith({
        data: {
          username: "testuser",
          gamesFound: 0,
          status: "failed",
          error: "still preparing",
        },
      });
      for (const [args] of vi.mocked(prisma.collection.update).mock.calls) {
        expect(args.data).not.toHaveProperty("lastSyncedAt");
      }
      expect(prisma.collection.update).toHaveBeenCalledWith({
        where: { id: "col-1" },
        data: { syncFailureCount: { increment: 1 }, nextAttemptAt: expect.any(Date) },
      });
    });

    it.each([
      [0, 5],
      [1, 10],
      [3, 40],
      [29, 360], // capped at 6 hours
    ])("with %i earlier failure(s) waits %i minutes", async (failures, minutes) => {
      vi.useFakeTimers();
      const now = new Date("2026-01-01T00:00:00Z");
      vi.setSystemTime(now);
      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        syncFailureCount: failures,
      });
      mockBggClient.getCollection.mockRejectedValue(new BggError("BGG_UPSTREAM", "down"));

      await syncCollection();

      expect(prisma.collection.update).toHaveBeenCalledWith({
        where: { id: "col-1" },
        data: {
          syncFailureCount: { increment: 1 },
          nextAttemptAt: new Date(now.getTime() + minutes * 60_000),
        },
      });
    });

    it.each([
      [7_200_000, 7_200_000], // longer than the backoff: wins
      [1_000, 300_000], // shorter: backoff wins
      [999_000_000, 86_400_000], // absurd: a day at most
    ])("Retry-After %i ms schedules %i ms ahead", async (retryAfter, wait) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(mockPrimaryCollection);
      mockBggClient.getCollection.mockRejectedValue(
        new BggError("BGG_RATE_LIMITED", "slow down", retryAfter)
      );

      await syncCollection();

      expect(prisma.collection.update).toHaveBeenCalledWith({
        where: { id: "col-1" },
        data: expect.objectContaining({ nextAttemptAt: new Date(Date.now() + wait) }),
      });
    });

    it("is not due until nextAttemptAt", async () => {
      vi.useFakeTimers();
      const next = new Date("2026-01-01T02:00:00Z");
      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        syncFailureCount: 1,
        nextAttemptAt: next,
      });

      vi.setSystemTime(next.getTime() - 1000);
      expect(await isSyncDue()).toBe(false);
      vi.setSystemTime(next.getTime() + 1000);
      expect(await isSyncDue()).toBe(true);
    });

    it("treats a username change during a failing fetch as an abort", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(mockPrimaryCollection);
      vi.mocked(prisma.collection.findUnique).mockResolvedValue({
        bggUsername: "someoneelse",
      } as never);
      mockBggClient.getCollection.mockRejectedValue(new BggError("BGG_UPSTREAM", "down"));

      const result = await syncCollection();

      expect(result.success).toBe(false);
      expect(result.error).toContain("username changed");
      expect(prisma.syncLog.create).not.toHaveBeenCalled();
      // only the lastAttemptAt stamp
      expect(prisma.collection.update).toHaveBeenCalledTimes(1);
    });

    it("lets a manual sync run during backoff", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        syncFailureCount: 5,
        nextAttemptAt: new Date(Date.now() + 3_600_000),
      });
      mockBggClient.getCollection.mockResolvedValue({ games: [], complete: true });

      expect((await syncCollection()).success).toBe(true);
      expect(mockBggClient.getCollection).toHaveBeenCalled();
    });

    it("is never due without a username", async () => {
      vi.mocked(prisma.collection.findFirst).mockResolvedValue({
        ...mockPrimaryCollection,
        bggUsername: null,
        lastSyncedAt: null,
      });

      expect(await isSyncDue()).toBe(false);
    });
  });

  // ============================================================================
  // scrapeGame tests
  // ============================================================================

  describe("scrapeGames", () => {
    const scrapeGame = async (id: string) => !(await scrapeGames([id])).has(id);

    it("should return false if game not found in DB", async () => {
      vi.mocked(prisma.game.findUnique).mockResolvedValue(null);
      const success = await scrapeGame("123");
      expect(success).toBe(false);
    });

    it("should scrape game details and update DB", async () => {
      vi.mocked(prisma.game.findUnique).mockResolvedValue({
        id: "123",
        name: "Test Game",
        isExpansion: false,
      } as Awaited<ReturnType<typeof prisma.game.findUnique>>);

      // Mock BGG client responses
      mockBggClient.getGamesDetails.mockResolvedValue([{
        id: "123",
        name: "Test Game",
        yearPublished: 2020,
        description: "Test Description",
        image: "http://example.com/image.jpg",
        thumbnail: "http://example.com/thumb.jpg",
        rating: 8.5,
        minPlayers: 2,
        maxPlayers: 4,
        minPlaytime: 30,
        maxPlaytime: 60,
        minAge: 12,
        categories: ["Strategy"],
        mechanics: ["Dice"],
        isExpansion: false,
        baseGameIds: [],
        expansionIds: [],
        designers: [],
        galleryImages: ["http://example.com/image.jpg", "http://example.com/version1.jpg"],
      }]);

      vi.mocked(prisma.gameRelationship.findMany).mockResolvedValue([]);

      const success = await scrapeGame("123");

      expect(success).toBe(true);
      expect(prisma.game.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "123" },
          data: expect.objectContaining({
            description: "Test Description",
            minPlayers: 2,
            maxPlayers: 4,
          }),
        })
      );
    });

    const details = (over: object) => ({
      id: "123",
      name: "Game",
      categories: [],
      mechanics: [],
      designers: [],
      isExpansion: false,
      baseGameIds: [],
      expansionIds: [],
      galleryImages: [],
      playerCountPoll: null,
      ...over,
    });

    const scrape = async (over: object, existing: string[]) => {
      vi.mocked(prisma.game.findUnique).mockResolvedValue({ id: "123", name: "Game" } as never);
      vi.mocked(prisma.game.findMany).mockResolvedValue(existing.map((id) => ({ id })) as never);
      mockBggClient.getGamesDetails.mockResolvedValue([details(over)]);
      expect(await scrapeGame("123")).toBe(true);
    };

    it("never replaces stored data with empty values, nor the user's choices", async () => {
      await scrape({ name: "", description: null, image: null, rating: null }, []);

      const { data } = vi.mocked(prisma.game.update).mock.calls[0][0];
      const written = Object.entries(data).filter(([, value]) => value !== undefined);
      expect(written.map(([key]) => key).sort()).toEqual(["isExpansion", "lastScraped"]);
      expect(prisma.game.updateMany).not.toHaveBeenCalled();
    });

    it.each([
      // The name of the user's edition stays
      ["¡Toma 6!", "6 nimmt!", null],
      ["That&#039;s Not a Hat", "That's Not a Hat", "That's Not a Hat"],
      ["Tom &amp; Jerry", "Another name", "Tom & Jerry"],
      ["", "6 nimmt!", "6 nimmt!"],
    ])("stored name %j, BGG's %j: writes %j", async (stored, fromBgg, written) => {
      vi.mocked(prisma.game.findUnique).mockResolvedValue({ id: "432", name: stored } as never);
      mockBggClient.getGamesDetails.mockResolvedValue([details({ id: "432", name: fromBgg })]);

      await scrapeGames(["432"]);

      expect(vi.mocked(prisma.game.update).mock.calls[0][0].data).not.toHaveProperty("name");
      if (written === null) expect(prisma.game.updateMany).not.toHaveBeenCalled();
      else {
        expect(prisma.game.updateMany).toHaveBeenCalledWith({
          where: { id: "432", name: stored },
          data: { name: written },
        });
      }
    });

    it.each([
      [["1"], "BoardGameGeek returned no data for this game"],
      [["1", "2"], "BoardGameGeek returned no data for any of these games"],
    ])("treats an answer with none of %j as a failed request", async (ids, message) => {
      vi.mocked(prisma.game.findUnique).mockResolvedValue({ id: "1", name: "A" } as never);
      mockBggClient.getGamesDetails.mockResolvedValue([]);

      await expect(scrapeGames(ids)).rejects.toMatchObject({ message, badAnswer: true });
      expect(prisma.game.update).not.toHaveBeenCalled();
    });

    it("fetches many games with one request, and fails only the missing or broken ones", async () => {
      vi.mocked(prisma.game.findUnique).mockImplementation((async ({ where }: never) =>
        (where as { id: string }).id === "9" ? null : { id: "x" }) as never);
      mockBggClient.getGamesDetails.mockResolvedValue([details({ id: "1" }), details({ id: "3" })]);
      vi.mocked(prisma.game.update)
        .mockResolvedValueOnce({} as never)
        .mockRejectedValueOnce(new Error("disk full"));

      const failed = await scrapeGames(["1", "2", "3", "9", "abc"]);

      expect(mockBggClient.getGamesDetails).toHaveBeenCalledTimes(1);
      expect(mockBggClient.getGamesDetails).toHaveBeenCalledWith(["1", "2", "3"], {
        versions: true,
      });
      expect(Object.fromEntries(failed)).toEqual({
        "2": "BoardGameGeek returned no data for this game",
        "3": "disk full",
        "9": "Game is not in the database",
        abc: "Not a BoardGameGeek id",
      });
    });

    it("throws when the request itself fails", async () => {
      vi.mocked(prisma.game.findUnique).mockResolvedValue({ id: "1" } as never);
      mockBggClient.getGamesDetails.mockRejectedValue(new BggError("BGG_UPSTREAM", "down"));

      await expect(scrapeGames(["1"])).rejects.toThrow("down");
      expect(prisma.game.update).not.toHaveBeenCalled();
    });

    const links = () =>
      vi.mocked(prisma.gameRelationship.upsert).mock.calls.map(([a]) => a.create);

    it("links an expansion to the base games we have", async () => {
      await scrape({ isExpansion: true, baseGameIds: ["100", "200"] }, ["100"]);

      expect(links()).toEqual([{ fromGameId: "123", toGameId: "100", type: "expands" }]);
    });

    it("links existing expansions when the base game is scraped later", async () => {
      await scrape({ expansionIds: ["500", "600"] }, ["500"]);

      expect(links()).toEqual([{ fromGameId: "500", toGameId: "123", type: "expands" }]);
      expect(prisma.game.updateMany).toHaveBeenCalledWith({
        // A scraped game keeps the type BGG gave it
        where: { id: { in: ["500"] }, lastScraped: null },
        data: { isExpansion: true },
      });
      expect(prisma.gameRelationship.deleteMany).not.toHaveBeenCalled();
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });

  // ============================================================================
  // performSyncWithAutoScrape tests
  // ============================================================================

  describe("performSyncWithAutoScrape", () => {
    it("should sync new games and report success", async () => {
      const collection = {
        ...mockPrimaryCollection,
        autoScrapeNewGames: false, // Disable auto-scrape to simplify test
      };

      // Mock both findFirst (for ensurePrimaryCollection) and findUnique (for syncCollection with ID)
      vi.mocked(prisma.collection.findFirst).mockResolvedValue(collection);
      vi.mocked(prisma.collection.findUnique).mockResolvedValue(collection);

      mockBggClient.getCollection.mockResolvedValue({ games: [
        { id: "1", name: "Game 1", yearPublished: 2020, isExpansion: false },
      ], complete: true });

      // Game is new
      vi.mocked(prisma.game.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.collectionGame.findUnique).mockResolvedValue(null);

      const result = await performSyncWithAutoScrape();

      expect(result.success).toBe(true);
      expect(result.created).toBe(1);
      expect(result.newGameIds).toContain("1");
    });
  });
});
