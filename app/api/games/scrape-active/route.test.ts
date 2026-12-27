import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthError } from "@/lib/http-error";
import { POST } from "./route";
import prisma from "@/lib/prisma";

// Mock Prisma
vi.mock("@/lib/prisma", () => ({
  default: {
    collectionGame: {
      findMany: vi.fn(),
    },
  },
}));

// Mock auth
vi.mock("@/lib/auth", () => ({
  requireAdmin: vi.fn(),
}));

// Mock scrape-queue (now uses async DB-backed queue)
vi.mock("@/lib/scrape-queue", () => ({
  enqueueScrapeMany: vi.fn(),
  getQueueStatus: vi.fn(),
}));

import { requireAdmin } from "@/lib/auth";
import { enqueueScrapeMany, getQueueStatus } from "@/lib/scrape-queue";
import { queueStatus, scrapeJob } from "@/test/factories";

describe("Scrape Active Games API Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getQueueStatus).mockResolvedValue(queueStatus({ isProcessing: true }));
  });

  // ============================================================================
  // POST /api/games/scrape-active
  // ============================================================================

  describe("POST /api/games/scrape-active", () => {
    it("should return 403 when not admin", async () => {
      vi.mocked(requireAdmin).mockRejectedValue(new AuthError("Forbidden"));

      const response = await POST();
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error).toBe("Forbidden");
    });

    it("should return success message when no active games", async () => {
      vi.mocked(requireAdmin).mockResolvedValue({
        id: "admin-1",
        email: "admin@example.com",
        name: "Admin",
        role: "admin",
        passwordHash: "hash",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(prisma.collectionGame.findMany).mockResolvedValue([]);

      const response = await POST();
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.message).toBe("No active games to scrape");
      expect(data.queued).toBe(0);
    });

    it("should queue the games without details", async () => {
      const mockCollectionGames = [
        { game: { id: "1", name: "Game One" } },
        { game: { id: "2", name: "Game Two" } },
        { game: { id: "3", name: "Game Three" } },
      ];
      const mockJobs = [
        scrapeJob({ gameName: "Game One", status: "pending" }),
        scrapeJob({ id: "job-2", gameId: "2", gameName: "Game Two", status: "pending" }),
        scrapeJob({
          id: "job-3",
          gameId: "3",
          gameName: "Game Three",
          status: "pending",
        }),
      ];

      vi.mocked(requireAdmin).mockResolvedValue({
        id: "admin-1",
        email: "admin@example.com",
        name: "Admin",
        role: "admin",
        passwordHash: "hash",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(prisma.collectionGame.findMany).mockResolvedValue(mockCollectionGames as never);
      vi.mocked(enqueueScrapeMany).mockResolvedValue(mockJobs);
      vi.mocked(getQueueStatus).mockResolvedValue(queueStatus({
        isProcessing: true,
        currentJob: mockJobs[0],
        pendingCount: 2,
        recentJobs: mockJobs,
      }));

      const response = await POST();
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.message).toBe("Queued 3 games for scraping");
      expect(data.queued).toBe(3);
      expect(data.queueStatus.isProcessing).toBe(true);
      expect(data.queueStatus.pendingCount).toBe(2);
      expect(enqueueScrapeMany).toHaveBeenCalledWith([
        { id: "1", name: "Game One" },
        { id: "2", name: "Game Two" },
        { id: "3", name: "Game Three" },
      ]);
    });

    it("should query games from collections", async () => {
      vi.mocked(requireAdmin).mockResolvedValue({
        id: "admin-1",
        email: "admin@example.com",
        name: "Admin",
        role: "admin",
        passwordHash: "hash",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(prisma.collectionGame.findMany).mockResolvedValue([]);

      await POST();

      expect(prisma.collectionGame.findMany).toHaveBeenCalledWith({
        include: {
          game: {
            select: { id: true, name: true },
          },
        },
        distinct: ["gameId"],
        where: { removedAt: null, game: { lastScraped: null } },
      });
    });

    it("should return immediately without waiting for scraping to complete", async () => {
      const mockCollectionGames = [
        { game: { id: "1", name: "Game One" } },
      ];
      const mockJobs = [
        scrapeJob({ gameName: "Game One", status: "pending" }),
      ];

      vi.mocked(requireAdmin).mockResolvedValue({
        id: "admin-1",
        email: "admin@example.com",
        name: "Admin",
        role: "admin",
        passwordHash: "hash",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(prisma.collectionGame.findMany).mockResolvedValue(mockCollectionGames as never);
      vi.mocked(enqueueScrapeMany).mockResolvedValue(mockJobs);

      const startTime = Date.now();
      const response = await POST();
      const elapsed = Date.now() - startTime;

      // Should return immediately (< 100ms) since it just queues
      expect(elapsed).toBeLessThan(100);
      expect(response.status).toBe(200);
    });
  });
});
