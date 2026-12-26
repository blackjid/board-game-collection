import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import prisma from "@/lib/prisma";

vi.mock("@/lib/api-auth", () => ({ denyUnlessAdmin: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  default: {
    pickSession: { count: vi.fn(), findMany: vi.fn() },
    game: { findMany: vi.fn() },
  },
}));

const session = (id: string) => ({
  id,
  gameIdsJson: "[]",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  players: [],
  votes: [],
});
const get = async (query: string) =>
  GET(new NextRequest(`http://localhost/api/pick/sessions/admin?${query}`));

describe("GET /api/pick/sessions/admin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.pickSession.count).mockResolvedValue(3);
    vi.mocked(prisma.game.findMany).mockResolvedValue([]);
  });

  it("pages by cursor and counts in the database", async () => {
    vi.mocked(prisma.pickSession.findMany).mockResolvedValue([session("c"), session("b")] as never);

    const first = await (await get("limit=1")).json();

    expect(first.sessions.map((s: { id: string }) => s.id)).toEqual(["c"]);
    expect(first.total).toBe(3);
    expect(first.stats).toEqual({ solo: 3, collaborative: 3, completed: 3 });

    await get(`limit=1&cursor=${first.nextCursor}`);
    expect(prisma.pickSession.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        where: {
          OR: [
            { createdAt: { lt: session("c").createdAt } },
            { createdAt: session("c").createdAt, id: { lt: "c" } },
          ],
        },
      })
    );
  });

  it("rejects a bad cursor", async () => {
    expect((await get("cursor=nope")).status).toBe(400);
  });
});
