// @vitest-environment node
// Wished-for games against a real database: never counted as owned, and gone
// from the wishlist once they join the collection.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined),
  }),
}));
vi.mock("@/lib/scrape-queue", () => ({ enqueueScrape: vi.fn(), enqueueScrapeMany: vi.fn() }));

describe("wishlists against a real database", () => {
  let db: TestDb;
  let session = "";
  let routes: Awaited<ReturnType<typeof importRoutes>>;

  async function importRoutes() {
    return {
      lists: await import("@/app/api/collections/route"),
      list: await import("@/app/api/collections/[id]/route"),
      games: await import("@/app/api/collections/[id]/games/route"),
      bulk: await import("@/app/api/collections/[id]/games/bulk/route"),
      duplicate: await import("@/app/api/collections/[id]/duplicate/route"),
      game: await import("@/app/api/games/[id]/route"),
      ownership: await import("@/app/api/games/[id]/ownership/route"),
      pick: await import("@/app/api/pick/route"),
      listPick: await import("@/app/api/lists/[slug]/pick/route"),
    };
  }

  beforeAll(async () => {
    db = await createTestDb();
    routes = await importRoutes();
    const auth = await import("@/lib/auth");
    const admin = await db.prisma.user.create({
      data: { email: "admin@example.test", role: "admin", passwordHash: "h" },
    });
    session = (await auth.createSession(admin.id, "h"))!;
  });

  beforeEach(async () => {
    cookieJar.set("session_id", session);
    await db.prisma.collection.deleteMany();
    await db.prisma.game.deleteMany();
    const game = (id: string, more = {}) =>
      db.prisma.game.create({ data: { id, name: `Game ${id}`, lastScraped: new Date(), ...more } });
    await game("owned");
    await game("sold");
    await game("wished");
    // Expands a game that is only wished for
    await game("expansion", { isExpansion: true });
    await db.prisma.gameRelationship.create({
      data: { fromGameId: "expansion", toGameId: "wished", type: "expands" },
    });
    await db.prisma.collection.create({
      data: {
        id: "main",
        name: "Main",
        isPrimary: true,
        games: {
          create: [{ gameId: "owned" }, { gameId: "expansion" }, { gameId: "sold", removedAt: new Date(), notes: "n" }],
        },
      },
    });
    await db.prisma.collection.create({
      data: {
        id: "wishes",
        name: "Wishes",
        slug: "wishes",
        isWishlist: true,
        isPublic: true,
        isLocked: true,
        games: { create: [{ gameId: "wished" }, { gameId: "sold" }] },
      },
    });
    await db.prisma.collection.create({
      data: { id: "party", name: "Party", slug: "party", games: { create: [{ gameId: "owned" }, { gameId: "wished" }] } },
    });
  });

  afterAll(() => db.cleanup());

  const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });
  const request = (method: string, body?: unknown) =>
    new NextRequest("http://localhost/api/x", {
      method,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const membership = async (collectionId: string) =>
    (await db.prisma.collectionGame.findMany({ where: { collectionId }, orderBy: { gameId: "asc" } })).map((l) => l.gameId);
  const add = (id: string, gameId: string) =>
    routes.bulk.POST(request("POST", { action: "add", games: [{ gameId }] }), params({ id }));
  const unlock = () => db.prisma.collection.update({ where: { id: "wishes" }, data: { isLocked: false } });

  // ============================================================================
  // Leaving the wishlist
  // ============================================================================

  it.each([
    ["the bulk route", "wished", () => add("main", "wished")],
    ["the single route", "wished", () => routes.games.POST(request("POST", { gameId: "wished" }), params({ id: "main" }))],
    ["the game page", "wished", () => routes.game.PATCH(request("PATCH", { isActive: true }), params({ id: "wished" }))],
    ["owning it again", "sold", () => routes.ownership.PATCH(request("PATCH", { owned: true }), params({ id: "sold" }))],
  ])("takes a game off the wishlist when added by %s", async (_, gameId, run) => {
    expect((await run()).status).toBe(200);

    expect(await membership("wishes")).toEqual(["sold", "wished"].filter((id) => id !== gameId));
    // Only wishlists let go of it
    expect(await membership("party")).toEqual(["owned", "wished"]);
  });

  it("keeps it when added to another list", async () => {
    await db.prisma.collectionGame.deleteMany({ where: { collectionId: "party", gameId: "wished" } });
    await add("party", "wished");

    expect(await membership("wishes")).toEqual(["sold", "wished"]);
  });

  // ============================================================================
  // Owned games stay out
  // ============================================================================

  it("refuses an owned game, one at a time or many, and takes one sold", async () => {
    await unlock();
    await db.prisma.collectionGame.deleteMany({ where: { collectionId: "wishes" } });

    const refused = await add("wishes", "owned");
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toContain("Game owned");
    const single = await routes.games.POST(request("POST", { gameId: "owned" }), params({ id: "wishes" }));
    expect(single.status).toBe(409);
    expect((await add("wishes", "sold")).status).toBe(200);
    expect(await membership("wishes")).toEqual(["sold"]);
  });

  it("makes a list a wishlist only when it has no owned game", async () => {
    const turnOn = () => routes.list.PATCH(request("PATCH", { isWishlist: true }), params({ id: "party" }));

    expect((await turnOn()).status).toBe(409);
    await db.prisma.collectionGame.deleteMany({ where: { collectionId: "party", gameId: "owned" } });
    expect((await turnOn()).status).toBe(200);
    expect(await db.prisma.collection.findUnique({ where: { id: "party" } })).toMatchObject({ isWishlist: true });
  });

  it("cannot be the collection itself, a smart list or a copy", async () => {
    const primary = await routes.list.PATCH(request("PATCH", { isWishlist: true }), params({ id: "main" }));
    expect(primary.status).toBe(400);
    const smart = await routes.lists.POST(
      request("POST", { name: "S", isWishlist: true, rule: { type: "never_played", config: {} } })
    );
    expect(smart.status).toBe(400);
    const copy = await routes.duplicate.POST(request("POST", { name: "C" }), params({ id: "wishes" }));
    expect(copy.status).toBe(400);
  });

  // ============================================================================
  // Not owned
  // ============================================================================

  it("stays out of the picker, and has none of its own", async () => {
    await db.prisma.collection.delete({ where: { id: "party" } });

    const { games } = await (await routes.pick.GET()).json();
    expect(games.map((g: { id: string }) => g.id).sort()).toEqual(["expansion", "owned"]);
    expect((await routes.listPick.GET(request("GET"), params({ slug: "wishes" }))).status).toBe(404);
    const { pages } = await (await import("@/lib/offline-pages")).getOfflinePages();
    expect(pages).toContain("/lists/wishes");
    expect(pages.filter((page) => page.includes("pick/lists") || page.includes("lists/wishes/pick"))).toEqual([]);
  });

  it("does not count as having the base game of an expansion", async () => {
    await db.prisma.collection.delete({ where: { id: "party" } });
    const { getActiveGames, getGameById } = await import("@/lib/games");
    const { getVisibility } = await import("@/lib/visibility");

    const expansion = (await getActiveGames()).find((g) => g.id === "expansion")!;
    expect(expansion.expandsGames).toMatchObject([{ id: "wished", inCollection: false }]);
    expect((await getGameById("expansion"))!.expandsGames).toMatchObject([{ inCollection: false }]);

    // A visitor may open what a public wishlist shows, but not as an owned game
    const visibility = (await getVisibility(null))!;
    expect(visibility.gameIds.has("wished")).toBe(true);
    expect(visibility.ownedIds.has("wished")).toBe(false);
  });
});
