import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import prisma from "@/lib/prisma";
import { BggError } from "@/lib/bgg/errors";

const client = { search: vi.fn(), getGamesDetails: vi.fn() };
vi.mock("@/lib/bgg", () => ({ getBggClient: () => client }));
vi.mock("@/lib/auth", () => ({ requireAuth: async () => ({ id: "u1", role: "user" }) }));

const request = () => new NextRequest("http://localhost/api/bgg/search?q=catan");

describe("GET /api/bgg/search when BGG fails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockRejectedValue(new Error("offline"));
    client.search.mockRejectedValue(new BggError("BGG_RATE_LIMITED", "slow down"));
  });

  it("answers with the error code when there is nothing local", async () => {
    vi.mocked(prisma.game.findMany).mockResolvedValue([]);

    const response = await GET(request());

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "slow down", code: "BGG_RATE_LIMITED" });
  });

  it("falls back to local games and flags the failure", async () => {
    vi.mocked(prisma.game.findMany).mockResolvedValue([
      { id: "13", name: "Catan", collections: [] },
    ] as never);

    const response = await GET(request());
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.results).toHaveLength(1);
    expect(data.code).toBe("BGG_RATE_LIMITED");
  });
});
