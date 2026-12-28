import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import prisma from "@/lib/prisma";
import { BggError } from "@/lib/bgg/errors";
import { clearBggSearchCache } from "@/lib/bgg-search";

const client = { search: vi.fn(), getGamesDetails: vi.fn() };
vi.mock("@/lib/bgg", () => ({ getBggClient: () => client }));
vi.mock("@/lib/auth", () => ({ requireAuth: async () => ({ id: "u1", role: "user" }) }));

const search = (params: string) => GET(new NextRequest(`http://localhost/api/bgg/search?${params}`));

describe("GET /api/bgg/search", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearBggSearchCache();
    client.search.mockResolvedValue([]);
    client.getGamesDetails.mockResolvedValue([]);
    vi.mocked(prisma.game.findMany).mockResolvedValue([]);
    vi.mocked(prisma.collectionGame.findMany).mockResolvedValue([]);
  });

  it("answers with the error code when there is nothing local", async () => {
    client.search.mockRejectedValue(new BggError("BGG_RATE_LIMITED", "slow down"));

    const response = await search("q=catan");

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "slow down", code: "BGG_RATE_LIMITED" });
  });

  it("falls back to local games and flags the failure", async () => {
    client.search.mockRejectedValue(new BggError("BGG_RATE_LIMITED", "slow down"));
    vi.mocked(prisma.game.findMany).mockResolvedValue([
      { id: "13", name: "Catan", designers: '["Klaus Teuber"]', collections: [] },
    ] as never);

    const response = await search("q=catan");
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.results).toMatchObject([{ id: "13", designers: ["Klaus Teuber"] }]);
    expect(data).toMatchObject({ code: "BGG_RATE_LIMITED", more: null });
  });

  it("reports a failed later page instead of repeating local games", async () => {
    client.search.mockRejectedValue(new BggError("BGG_UPSTREAM", "down"));

    expect((await search("q=catan&offset=20")).status).toBe(502);
    expect(prisma.game.findMany).not.toHaveBeenCalled();
  });

  it("gives the parameters of the next page", async () => {
    client.search.mockResolvedValue(
      Array.from({ length: 25 }, (_, i) => ({ id: `${i}`, name: `War ${i}`, yearPublished: null, isExpansion: false }))
    );

    const first = await (await search("q=war")).json();
    expect(first.results).toHaveLength(20);
    expect(first.more).toEqual({ q: "war", offset: 20 });

    const last = await (await search("q=war&offset=20")).json();
    expect(last.results).toHaveLength(5);
    expect(last.more).toBeNull();
  });

  it.each(["q=a", "q=%20%20a", `q=${"a".repeat(101)}`, "q=catan&offset=-1", "q=catan&offset=x", `q=catan&designer=${"a".repeat(101)}`])(
    "rejects %s",
    async (params) => {
      expect((await search(params)).status).toBe(400);
      expect(client.search).not.toHaveBeenCalled();
    }
  );
});
