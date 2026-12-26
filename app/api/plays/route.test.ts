import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthError, HttpError } from "@/lib/http-error";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

// Mock dependencies
vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/plays", () => ({
  createGamePlay: vi.fn(),
  getGamePlaysPage: vi.fn(),
}));

import { requireAuth } from "@/lib/auth";
import { createGamePlay, getGamePlaysPage } from "@/lib/plays";
import { PlayError } from "@/lib/play-error";

describe("app/api/plays/route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ============================================================================
  // GET /api/plays - List plays
  // ============================================================================

  describe("GET", () => {
    it("should list all plays without filters", async () => {
      const mockPlays = [
        {
          id: "play1",
          gameId: "game1",
          loggedById: "user1",
          playedAt: "2026-01-01T00:00:00.000Z",
          location: "Home",
          duration: 90,
          notes: "Fun game",
          players: [{ id: "p1", name: "Alice", isWinner: true }],
        },
      ];

      vi.mocked(getGamePlaysPage).mockResolvedValue({ items: mockPlays, nextCursor: null, total: 1 } as any);

      const request = new NextRequest("http://localhost:3000/api/plays");
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.plays).toEqual(mockPlays);
      expect(getGamePlaysPage).toHaveBeenCalledWith({
        gameId: undefined,
        userId: undefined,
        cursor: undefined,
        limit: 100,
      });
    });

    it("should list plays filtered by gameId", async () => {
      const mockPlays = [
        {
          id: "play1",
          gameId: "game1",
          loggedById: "user1",
          playedAt: "2026-01-01T00:00:00.000Z",
          location: "Home",
          duration: 90,
          notes: null,
          players: [],
        },
      ];

      vi.mocked(getGamePlaysPage).mockResolvedValue({ items: mockPlays, nextCursor: null, total: 1 } as any);

      const request = new NextRequest(
        "http://localhost:3000/api/plays?gameId=game1"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(getGamePlaysPage).toHaveBeenCalledWith({
        gameId: "game1",
        userId: undefined,
        cursor: undefined,
        limit: 100,
      });
    });

    it("should list plays filtered by userId and limit", async () => {
      vi.mocked(getGamePlaysPage).mockResolvedValue({ items: [], nextCursor: null, total: 0 });

      const request = new NextRequest(
        "http://localhost:3000/api/plays?userId=user1&limit=10"
      );
      const response = await GET(request);

      expect(response.status).toBe(200);
      expect(getGamePlaysPage).toHaveBeenCalledWith({
        gameId: undefined,
        userId: "user1",
        cursor: undefined,
        limit: 10,
      });
    });

    it.each(["-5", "0", "abc"])("should reject limit=%s", async (limit) => {
      const response = await GET(new NextRequest(`http://localhost:3000/api/plays?limit=${limit}`));

      expect(response.status).toBe(400);
      expect(getGamePlaysPage).not.toHaveBeenCalled();
    });

    it("should cap a large limit", async () => {
      vi.mocked(getGamePlaysPage).mockResolvedValue({ items: [], nextCursor: null, total: 0 });

      await GET(new NextRequest("http://localhost:3000/api/plays?limit=100000"));

      expect(getGamePlaysPage).toHaveBeenCalledWith(expect.objectContaining({ limit: 100 }));
    });

    it("should reject a bad cursor", async () => {
      vi.mocked(getGamePlaysPage).mockRejectedValue(new HttpError("Invalid cursor", 400));

      const response = await GET(new NextRequest("http://localhost:3000/api/plays?cursor=x"));

      expect(response.status).toBe(400);
    });

    it("should handle errors", async () => {
      vi.mocked(getGamePlaysPage).mockRejectedValue(new Error("Database error"));

      const request = new NextRequest("http://localhost:3000/api/plays");
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(500);
      expect(data.error).toBe("Failed to list plays");
    });
  });

  // ============================================================================
  // POST /api/plays - Create play
  // ============================================================================

  describe("POST", () => {
    const mockUser = { id: "user1", email: "test@test.com", role: "user" };

    it.each([400, 409] as const)("should pass a %i play error on to the user", async (status) => {
      vi.mocked(requireAuth).mockResolvedValue({ id: "user1" } as never);
      vi.mocked(createGamePlay).mockRejectedValue(new PlayError("Why", status));

      const response = await POST(
        new NextRequest("http://localhost:3000/api/plays", {
          method: "POST",
          body: JSON.stringify({ gameId: "g", players: [{ name: "A" }] }),
        })
      );

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: "Why" });
    });

    it("should create a play successfully", async () => {
      vi.mocked(requireAuth).mockResolvedValue(mockUser as any);

      const mockPlay = {
        id: "play1",
        gameId: "game1",
        loggedById: "user1",
        playedAt: "2026-01-03T00:00:00.000Z",
        location: "Home",
        duration: 90,
        notes: "Great game",
        players: [
          { id: "p1", name: "Alice", isWinner: true },
          { id: "p2", name: "Bob", isWinner: false },
        ],
      };

      vi.mocked(createGamePlay).mockResolvedValue(mockPlay as any);

      const request = new NextRequest("http://localhost:3000/api/plays", {
        method: "POST",
        body: JSON.stringify({
          gameId: "game1",
          playedAt: "2026-01-03T15:00:00Z",
          location: "Home",
          duration: 90,
          notes: "Great game",
          players: [
            { name: "Alice", isWinner: true },
            { name: "Bob", isWinner: false },
          ],
        }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(201);
      expect(data.play).toEqual(mockPlay);
      expect(createGamePlay).toHaveBeenCalledWith("user1", {
        gameId: "game1",
        playedAt: "2026-01-03T15:00:00Z",
        location: "Home",
        duration: 90,
        notes: "Great game",
        players: [
          { name: "Alice", isWinner: true },
          { name: "Bob", isWinner: false },
        ],
      });
    });

    it("should require authentication", async () => {
      vi.mocked(requireAuth).mockRejectedValue(new AuthError("Unauthorized"));

      const request = new NextRequest("http://localhost:3000/api/plays", {
        method: "POST",
        body: JSON.stringify({
          gameId: "game1",
          players: [{ name: "Alice" }],
        }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error).toBe("Unauthorized");
    });

    it("should validate gameId is required", async () => {
      vi.mocked(requireAuth).mockResolvedValue(mockUser as any);

      const request = new NextRequest("http://localhost:3000/api/plays", {
        method: "POST",
        body: JSON.stringify({
          players: [{ name: "Alice" }],
        }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toBe("gameId is required");
    });

    it("should validate at least one player is required", async () => {
      vi.mocked(requireAuth).mockResolvedValue(mockUser as any);

      const request = new NextRequest("http://localhost:3000/api/plays", {
        method: "POST",
        body: JSON.stringify({
          gameId: "game1",
          players: [],
        }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toBe("At least one player is required");
    });

    it("should validate player names are not empty", async () => {
      vi.mocked(requireAuth).mockResolvedValue(mockUser as any);

      const request = new NextRequest("http://localhost:3000/api/plays", {
        method: "POST",
        body: JSON.stringify({
          gameId: "game1",
          players: [{ name: "" }],
        }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toBe("All players must have a name");
    });

    it("should validate duration is positive", async () => {
      vi.mocked(requireAuth).mockResolvedValue(mockUser as any);

      const request = new NextRequest("http://localhost:3000/api/plays", {
        method: "POST",
        body: JSON.stringify({
          gameId: "game1",
          duration: -10,
          players: [{ name: "Alice" }],
        }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toBe("Duration must be a positive number");
    });

    it("should handle database errors", async () => {
      vi.mocked(requireAuth).mockResolvedValue(mockUser as any);
      vi.mocked(createGamePlay).mockRejectedValue(new Error("Database error"));

      const request = new NextRequest("http://localhost:3000/api/plays", {
        method: "POST",
        body: JSON.stringify({
          gameId: "game1",
          players: [{ name: "Alice" }],
        }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(500);
      expect(data.error).toBe("Failed to create play");
    });
  });
});
