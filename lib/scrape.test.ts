import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import prisma from "@/lib/prisma";
import { BggError } from "@/lib/bgg/errors";
import { scrapeGames } from "./scrape";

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

describe("lib/scrape", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
    // Interactive transactions run against the same mocks
    vi.mocked(prisma.$transaction).mockImplementation(((run: (tx: typeof prisma) => unknown) =>
      run(prisma)) as never);
  });

  afterEach(() => {
    vi.resetAllMocks();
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
});
