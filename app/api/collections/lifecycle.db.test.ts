// @vitest-environment node
// What deleting, sharing, copying and editing a list does to the stored data
// and to what an anonymous visitor may read, against a real database.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined,
  }),
}));
vi.mock("@/lib/scrape-queue", () => ({ enqueueScrape: vi.fn(), enqueueScrapeMany: vi.fn() }));

describe("collections against a real database", () => {
  let db: TestDb;
  let session = "";
  let routes: Awaited<ReturnType<typeof importRoutes>>;

  async function importRoutes() {
    return {
      list: await import("./[id]/route"),
      games: await import("./[id]/games/route"),
      bulk: await import("./[id]/games/bulk/route"),
      share: await import("./[id]/share/route"),
      duplicate: await import("./[id]/duplicate/route"),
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
    await db.prisma.player.deleteMany();
    await db.prisma.player.create({ data: { id: "p", displayName: "Robin" } });
    for (const id of ["1", "2", "3"]) {
      await db.prisma.game.create({ data: { id, name: `Game ${id}` } });
    }
    await db.prisma.collection.create({
      data: { id: "main", name: "Main", isPrimary: true, games: { create: [{ gameId: "1" }, { gameId: "2" }] } },
    });
    await db.prisma.collection.create({
      data: {
        id: "party",
        name: "Party",
        // Game 3 is not owned: it is not in the primary collection
        games: { create: [{ gameId: "1", contributorId: "p" }, { gameId: "3" }] },
      },
    });
  });

  afterAll(() => db.cleanup());

  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const request = (method: string, body?: unknown, query = "") =>
    new NextRequest(`http://localhost/api/collections/x${query}`, {
      method,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const membership = async (collectionId: string) =>
    (await db.prisma.collectionGame.findMany({ where: { collectionId }, orderBy: { gameId: "asc" } })).map(
      (link) => link.gameId
    );
  async function anonymousStatus(id: string, shareToken?: string) {
    cookieJar.clear();
    const query = shareToken ? `?shareToken=${shareToken}` : "";
    const { status } = await routes.list.GET(request("GET", undefined, query), params(id));
    cookieJar.set("session_id", session);
    return status;
  }

  it("should refuse to delete the primary collection", async () => {
    const response = await routes.list.DELETE(request("DELETE"), params("main"));

    expect(response.status).toBe(400);
    expect(await membership("main")).toEqual(["1", "2"]);
  });

  it("should delete a list but none of its games or people", async () => {
    const response = await routes.list.DELETE(request("DELETE"), params("party"));

    expect(response.status).toBe(200);
    expect(await membership("party")).toEqual([]);
    expect(await membership("main")).toEqual(["1", "2"]);
    expect(await db.prisma.game.count()).toBe(3);
    expect(await db.prisma.player.count()).toBe(1);
  });

  it("should end access for an old share link when it is replaced or removed", async () => {
    const share = async () =>
      (await (await routes.share.POST(request("POST"), params("party"))).json()).shareToken as string;

    const first = await share();
    expect(await anonymousStatus("party")).toBe(401);
    expect(await anonymousStatus("party", first)).toBe(200);

    const second = await share();
    expect(await anonymousStatus("party", first)).toBe(401);
    expect(await anonymousStatus("party", second)).toBe(200);

    await routes.share.DELETE(request("DELETE"), params("party"));
    expect(await anonymousStatus("party", second)).toBe(401);
  });

  it("should open and close a list to the public", async () => {
    await routes.list.PATCH(request("PATCH", { isPublic: true }), params("party"));
    expect(await anonymousStatus("party")).toBe(200);

    await routes.list.PATCH(request("PATCH", { isPublic: false }), params("party"));
    expect(await anonymousStatus("party")).toBe(401);
  });

  it("should copy only owned games, keeping who brings them but not the sharing", async () => {
    await db.prisma.collection.update({ where: { id: "party" }, data: { isPublic: true, shareToken: "t" } });

    const response = await routes.duplicate.POST(request("POST", { name: "Copy" }), params("party"));
    const { collection, gamesSkipped } = await response.json();

    expect(gamesSkipped).toBe(1);
    const copy = await db.prisma.collection.findUnique({
      where: { id: collection.id },
      include: { games: true },
    });
    expect(copy).toMatchObject({ isPrimary: false, isPublic: false, shareToken: null });
    expect(copy!.games.map((g) => [g.gameId, g.contributorId])).toEqual([["1", "p"]]);
  });

  it("should add a game once and remove it from that list only", async () => {
    const add = () => routes.games.POST(request("POST", { gameId: "2" }), params("party"));
    expect((await add()).status).toBe(200);
    expect((await add()).status).toBe(400);
    expect(await membership("party")).toEqual(["1", "2", "3"]);

    const remove = () => routes.games.DELETE(request("DELETE", { gameId: "1" }), params("party"));
    expect((await remove()).status).toBe(200);
    expect((await remove()).status).toBe(404);
    expect(await membership("party")).toEqual(["2", "3"]);
    expect(await membership("main")).toEqual(["1", "2"]);
  });

  describe("a locked list", () => {
    const patch = (id: string, body: object) => routes.list.PATCH(request("PATCH", body), params(id));
    const bulk = (action: string, gameId: string, contributorId?: string) =>
      routes.bulk.POST(request("POST", { action, games: [{ gameId }], contributorId }), params("party"));

    beforeEach(async () => {
      expect((await patch("party", { isLocked: true })).status).toBe(200);
    });

    it("refuses to gain or lose games, or to be deleted, until it is unlocked", async () => {
      const tries = {
        add: () => routes.games.POST(request("POST", { gameId: "2" }), params("party")),
        remove: () => routes.games.DELETE(request("DELETE", { gameId: "1" }), params("party")),
        bulkAdd: () => bulk("add", "2"),
        bulkRemove: () => bulk("remove", "1"),
        delete: () => routes.list.DELETE(request("DELETE"), params("party")),
      };
      for (const [name, attempt] of Object.entries(tries)) {
        const response = await attempt();
        expect([name, response.status]).toEqual([name, 409]);
        expect((await response.json()).error).toContain('"Party" is locked');
      }
      expect(await membership("party")).toEqual(["1", "3"]);

      await patch("party", { isLocked: false });
      expect((await tries.add()).status).toBe(200);
      expect((await tries.bulkRemove()).status).toBe(200);
      expect(await membership("party")).toEqual(["2", "3"]);
      expect((await tries.delete()).status).toBe(200);
    });

    it("can still be renamed, shared, copied and given contributors", async () => {
      expect((await patch("party", { name: "Loud", isPublic: true })).status).toBe(200);
      expect((await routes.share.POST(request("POST"), params("party"))).status).toBe(200);
      expect((await bulk("contributor", "3", "p")).status).toBe(200);

      const copied = await routes.duplicate.POST(request("POST", { name: "Copy" }), params("party"));
      const { collection } = await copied.json();
      const locks = await db.prisma.collection.findMany({ where: { id: { in: ["party", collection.id] } } });
      expect(Object.fromEntries(locks.map((c) => [c.name, c.isLocked]))).toEqual({ Loud: true, Copy: false });
    });

    it("is never the main collection or a smart list", async () => {
      await db.prisma.collection.create({ data: { id: "smart", name: "Smart", type: "automatic" } });
      for (const id of ["main", "smart"]) {
        expect((await patch(id, { isLocked: true })).status).toBe(400);
      }
      expect((await patch("party", { isLocked: "yes" })).status).toBe(400);
    });
  });
});
