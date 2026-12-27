// @vitest-environment node
// Input limits and error statuses, against a real database: not-found, cascades
// and clean-up filters can't be proven with a mocked Prisma client.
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
vi.mock("@/lib/scrape-queue", () => ({ enqueueScrape: vi.fn() }));

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const IMAGE = "https://cf.geekdo-images.com/a.jpg";

describe("API input limits against a real database", () => {
  let db: TestDb;
  let pick: typeof import("@/lib/pick-sessions");
  const tokens: Record<"admin" | "user", string> = { admin: "", user: "" };

  beforeAll(async () => {
    db = await createTestDb();
    pick = await import("@/lib/pick-sessions");
    const auth = await import("@/lib/auth");
    for (const role of ["admin", "user"] as const) {
      const user = await db.prisma.user.create({
        data: { email: `${role}@x`, role, passwordHash: "h" },
      });
      tokens[role] = (await auth.createSession(user.id, "h"))!;
    }
    await db.prisma.game.create({ data: { id: "1", name: "One" } });
    await db.prisma.collection.deleteMany({ where: { isPrimary: true } });
    await db.prisma.collection.create({
      data: { id: "main", name: "Main", isPrimary: true, games: { create: { gameId: "1" } } },
    });
  });

  beforeEach(async () => {
    cookieJar.clear();
    pick.resetCreationLimiter();
    vi.unstubAllEnvs();
    await db.prisma.pickSession.deleteMany();
  });

  afterAll(() => db.cleanup());

  const as = (role: "admin" | "user") => cookieJar.set("session_id", tokens[role]);

  function request(url: string, method = "GET", body?: unknown, headers?: HeadersInit) {
    return new NextRequest(`http://localhost${url}`, {
      method,
      headers,
      ...(body !== undefined && {
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    });
  }

  const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });

  const newSession = async (body: object = {}, headers?: HeadersInit) => {
    const { POST } = await import("./pick/sessions/route");
    const base = { hostName: "Ann", filters: {}, gameIds: ["1"] };
    return POST(request("/api/pick/sessions", "POST", { ...base, ...body }, headers));
  };

  // ==========================================================================
  // Errors
  // ==========================================================================

  it("should answer 400 to malformed JSON", async () => {
    as("admin");
    const { POST } = await import("./collections/route");
    const response = await POST(request("/api/collections", "POST", "{"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid JSON" });
  });

  it("should answer 400, not 500, to wrong types", async () => {
    as("admin");
    const collections = await import("./collections/route");
    const settings = await import("./settings/route");
    const players = await import("./players/route");

    const responses = [
      await collections.POST(request("/api/collections", "POST", { name: "A", description: 5 })),
      await settings.PATCH(request("/api/settings", "PATCH", { collectionName: 5 })),
      await settings.PATCH(request("/api/settings", "PATCH", { syncSchedule: "hourly" })),
      await players.POST(request("/api/players", "POST", { displayName: "x".repeat(101) })),
    ];

    expect(responses.map((r) => r.status)).toEqual([400, 400, 400, 400]);
  });

  it("should answer 404 for records that don't exist", async () => {
    as("admin");
    const player = await import("./players/[id]/route");
    const location = await import("./locations/[id]/route");
    const user = await import("./auth/users/[id]/route");
    const missing = params({ id: "missing" });

    const responses = [
      await player.DELETE(request("/api/players/missing", "DELETE"), missing),
      await player.PATCH(request("/api/players/missing", "PATCH", {}), missing),
      await location.DELETE(request("/api/locations/missing", "DELETE"), missing),
      await location.PATCH(request("/api/locations/missing", "PATCH", { name: "A" }), missing),
      await user.DELETE(request("/api/auth/users/missing", "DELETE"), missing),
    ];

    expect(responses.map((r) => r.status)).toEqual([404, 404, 404, 404, 404]);
  });

  it("should let only admins edit or delete a location", async () => {
    const location = await import("./locations/[id]/route");
    const { id } = await db.prisma.savedLocation.create({
      data: { name: "Home", latitude: 1, longitude: 2 },
    });
    const edit = () =>
      location.PATCH(request("/l", "PATCH", { name: "Club" }), params({ id }));
    const remove = () => location.DELETE(request("/l", "DELETE"), params({ id }));

    as("user");
    expect([(await edit()).status, (await remove()).status]).toEqual([403, 403]);
    as("admin");
    expect([(await edit()).status, (await remove()).status]).toEqual([200, 200]);
  });

  // ==========================================================================
  // Games
  // ==========================================================================

  it("should only create games with a numeric id", async () => {
    as("user");
    const { POST } = await import("./games/route");
    const create = (gameId: unknown) =>
      POST(request("/api/games", "POST", { gameId, name: "New" }));

    expect((await create("1&versions=1")).status).toBe(400);
    expect((await create(5)).status).toBe(400);
    expect((await create("42")).status).toBe(200);
    expect(await db.prisma.game.count({ where: { id: "1&versions=1" } })).toBe(0);
  });

  it("should still accept an older game with another id form", async () => {
    await db.prisma.game.create({ data: { id: "custom-1", name: "Homemade" } });
    as("admin");
    const { POST } = await import("./collections/[id]/games/route");
    const add = (gameId: string) =>
      POST(request("/c", "POST", { gameId, name: "x" }), params({ id: "main" }));

    expect((await add("custom-1")).status).toBe(200);
    expect((await add("custom-2")).status).toBe(400);
    await db.prisma.game.delete({ where: { id: "custom-1" } });
  });

  it.each([
    "http://cf.geekdo-images.com/a.jpg",
    "https://evil.example/a.jpg",
    "https://cf.geekdo-images.com.evil.example/a.jpg",
    "javascript:alert(1)",
    "a.jpg",
  ])("should refuse %s as a thumbnail", async (url) => {
    as("admin");
    const { PATCH } = await import("./games/[id]/preferences/route");
    for (const body of [{ selectedThumbnail: url }, { componentImages: [IMAGE, url] }]) {
      const response = await PATCH(request("/g", "PATCH", body), params({ id: "1" }));
      expect(response.status).toBe(400);
    }
  });

  it("should save and clear a BGG thumbnail", async () => {
    as("admin");
    const { PATCH } = await import("./games/[id]/preferences/route");
    for (const selectedThumbnail of [IMAGE, null]) {
      const response = await PATCH(
        request("/g", "PATCH", { selectedThumbnail }),
        params({ id: "1" })
      );
      expect((await response.json()).selectedThumbnail).toBe(selectedThumbnail);
    }
  });

  // ==========================================================================
  // Pick sessions
  // ==========================================================================

  it("should limit game count, filters and body size", async () => {
    const tooMany = Array.from({ length: pick.MAX_SESSION_GAMES + 1 }, (_, i) => `${i}`);

    expect((await newSession({ gameIds: tooMany })).status).toBe(400);
    expect((await newSession({ filters: undefined })).status).toBe(400);
    expect((await newSession({ filters: { x: "x".repeat(300_000) } })).status).toBe(413);
    expect(await db.prisma.pickSession.count()).toBe(0);
  });

  it("should cap a name and a small body", async () => {
    const { session } = await (await newSession({ hostName: "n".repeat(80) })).json();
    expect(session.hostName).toHaveLength(30);

    const { POST } = await import("./pick/sessions/[code]/join/route");
    const response = await POST(
      request("/j", "POST", { playerName: "x".repeat(5000) }),
      params({ code: session.code })
    );
    expect(response.status).toBe(413);
  });

  it("should not let a session grow without bound", async () => {
    const { session } = await (await newSession()).json();
    const { id } = await db.prisma.pickSession.findUniqueOrThrow({ where: { code: session.code } });
    await db.prisma.pickSessionPlayer.createMany({
      data: Array.from({ length: pick.MAX_PLAYERS_PER_SESSION - 1 }, (_, i) => ({
        sessionId: id,
        name: `p${i}`,
      })),
    });

    await expect(pick.joinSession(session.code, "one more", [])).rejects.toMatchObject({
      status: 409,
    });
  });

  it("should limit guests by address, not the family by one guest", async () => {
    vi.stubEnv("TRUST_PROXY", "1");
    const from = (ip: string) => newSession({}, { "x-forwarded-for": ip });
    for (let i = 0; i < pick.CREATIONS_PER_IP; i++) pick.takeCreationSlot("203.0.113.1");

    expect((await from("203.0.113.1")).status).toBe(429);
    expect((await from("203.0.113.2")).status).toBe(200);
    as("user");
    expect((await from("203.0.113.1")).status).toBe(200);
  });

  it("should use a generous shared cap when no address is known", async () => {
    for (let i = 0; i < pick.CREATIONS_WITHOUT_IP - 1; i++) pick.takeCreationSlot(null);

    expect((await newSession()).status).toBe(200);
    expect((await newSession()).status).toBe(429);
  });

  it("should cap all guests together, whatever their address", async () => {
    vi.stubEnv("TRUST_PROXY", "1");
    for (let i = 0; i < pick.CREATIONS_ALL_GUESTS; i++) pick.takeCreationSlot(`10.0.0.${i % 50}`);

    expect((await newSession({}, { "x-forwarded-for": "203.0.113.9" })).status).toBe(429);
    as("user");
    expect((await newSession({}, { "x-forwarded-for": "203.0.113.9" })).status).toBe(200);
  });

  it("should store only known, well-typed filters", async () => {
    const filters = { players: 3, categories: ["Family"], junk: "x".repeat(100_000) };
    expect((await newSession({ filters })).status).toBe(200);

    const { filtersJson } = await db.prisma.pickSession.findFirstOrThrow();
    expect(JSON.parse(filtersJson)).toEqual({
      players: 3,
      bestOnly: false,
      kidsPlaying: null,
      time: null,
      weight: null,
      categories: ["Family"],
      includeExpansions: false,
    });
  });

  it.each([
    { players: "3" },
    { players: -1 },
    { kidsPlaying: "no" },
    { time: "quick" },
    { time: 45 },
    { bestOnly: "yes" },
    { weight: "huge" },
    { categories: ["x".repeat(101)] },
    { categories: Array(101).fill("a") },
    { includeExpansions: null },
  ])("should refuse filters %o", async (filters) => {
    const response = await newSession({ filters });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("Reload the page and try again");
  });

  it("should expire only sessions unfinished and idle for a month", async () => {
    const make = (
      code: string,
      age: number,
      data: { status?: string; startedAt?: Date; joinedAt?: Date; votedAt?: Date } = {}
    ) =>
      db.prisma.pickSession.create({
        data: {
          code,
          hostName: "h",
          filtersJson: "{}",
          gameIdsJson: "[]",
          createdAt: ago(age),
          status: data.status,
          startedAt: data.startedAt,
          players: { create: { name: "h", joinedAt: data.joinedAt ?? ago(age) } },
        },
        include: { players: true },
      });
    await make("LOBBY", 31);
    await make("WEEK", 8);
    await make("JOINED", 40, { joinedAt: ago(1) });
    await make("STARTED", 40, { startedAt: ago(1) });
    await make("FINISHED", 1000, { status: "completed" });
    const voted = await make("VOTED", 40, { startedAt: ago(40) });
    await db.prisma.pickSessionVote.create({
      data: {
        sessionId: voted.id,
        playerId: voted.players[0].id,
        gameId: "1",
        decision: "like",
        createdAt: ago(1),
      },
    });

    await pick.expireOldSessions();

    const left = await db.prisma.pickSession.findMany();
    expect(left.map((s) => s.code).sort()).toEqual(
      ["FINISHED", "JOINED", "STARTED", "VOTED", "WEEK"]
    );
    expect(await db.prisma.pickSessionPlayer.count()).toBe(5);
  });

  // ==========================================================================
  // Constraints, names and queueing
  // ==========================================================================

  it("should answer 400 to a play that refers to nothing", async () => {
    as("user");
    const { POST } = await import("./plays/route");
    const response = await POST(
      request("/api/plays", "POST", { gameId: "999", players: [{ name: "Ann" }] })
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "A referenced record does not exist" });
  });

  it("should say when a name is only too long", async () => {
    as("admin");
    const collections = await import("./collections/route");
    const locations = await import("./locations/route");

    const list = await collections.POST(
      request("/api/collections", "POST", { name: "x".repeat(101) })
    );
    const place = await locations.POST(
      request("/api/locations", "POST", { name: "x".repeat(201), latitude: 0, longitude: 0 })
    );

    expect((await list.json()).error).toBe("Name must be at most 100 characters");
    expect((await place.json()).error).toBe("Name must be at most 200 characters");
  });

  it("should add a game even if it can't be queued for scraping", async () => {
    const { enqueueScrape } = await import("@/lib/scrape-queue");
    vi.mocked(enqueueScrape).mockRejectedValue(new Error("queue down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    as("admin");
    const games = await import("./games/route");
    const listed = await import("./collections/[id]/games/route");

    const first = await games.POST(request("/api/games", "POST", { gameId: "70", name: "A" }));
    const second = await listed.POST(
      request("/c", "POST", { gameId: "71", name: "B" }),
      params({ id: "main" })
    );

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
    await db.prisma.game.deleteMany({ where: { id: { in: ["70", "71"] } } });
  });
});
