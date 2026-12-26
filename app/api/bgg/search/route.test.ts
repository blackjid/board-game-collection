import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import prisma from "@/lib/prisma";
import { BggError } from "@/lib/bgg/errors";
import { bggSearchCache } from "@/lib/bgg-search-cache";

const client = {
  search: vi.fn(),
  getGamesDetails: vi.fn(),
  urgentRequest: (task: () => unknown) => task(),
};
vi.mock("@/lib/bgg", () => ({ getBggClient: () => client }));
vi.mock("@/lib/auth", () => ({ requireAuth: async () => ({ id: "u1", role: "user" }) }));

const request = () => new NextRequest("http://localhost/api/bgg/search?q=catan");

describe("GET /api/bgg/search when BGG fails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bggSearchCache.clear();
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

describe("GET /api/bgg/search caching", () => {
  const search = (q: string) => GET(new NextRequest(`http://localhost/api/bgg/search?q=${q}`));
  const hit = { id: "13", name: "Catan", yearPublished: 1995, thumbnail: "t.jpg", isExpansion: false };

  beforeEach(() => {
    vi.clearAllMocks();
    bggSearchCache.clear();
    global.fetch = vi.fn().mockRejectedValue(new Error("offline"));
    client.search.mockResolvedValue([hit]);
    vi.mocked(prisma.game.findMany).mockResolvedValue([]);
  });

  it("asks BGG once for a repeated search, ignoring case and spaces", async () => {
    await search("Catan");
    const response = await search("%20catan%20");

    expect((await response.json()).results).toMatchObject([{ id: "13" }]);
    expect(client.search).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("asks again after five minutes", async () => {
    vi.useFakeTimers();
    await search("catan");
    vi.advanceTimersByTime(5 * 60 * 1000 + 1);
    await search("catan");
    vi.useRealTimers();

    expect(client.search).toHaveBeenCalledTimes(2);
  });

  it("does not cache a failure", async () => {
    client.search.mockRejectedValueOnce(new BggError("BGG_UPSTREAM", "down"));

    expect((await search("catan")).status).toBe(502);
    expect((await search("catan")).status).toBe(200);
    expect(client.search).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["no matches", []],
    ["no thumbnails at all", [{ ...hit, thumbnail: null }]],
  ])("does not cache a fallback answer with %s", async (_, results) => {
    client.search.mockResolvedValue(results);

    await search("catan");
    await search("catan");

    expect(client.search).toHaveBeenCalledTimes(2);
  });

  it("asks again when the thumbnails failed to load", async () => {
    global.fetch = vi.fn();
    client.getGamesDetails.mockRejectedValueOnce(new Error("down")).mockResolvedValue([]);
    vi.mocked(global.fetch).mockImplementation(async () =>
      Response.json({ items: [{ objectid: "13", name: "Catan", thumbnail: "small.jpg" }] })
    );

    await search("catan");
    await search("catan");
    await search("catan");

    // Failed, then fetched and cached
    expect(client.getGamesDetails).toHaveBeenCalledTimes(2);
  });

  it("rejects a very long query", async () => {
    expect((await search("a".repeat(101))).status).toBe(400);
    expect(client.search).not.toHaveBeenCalled();
  });
});
