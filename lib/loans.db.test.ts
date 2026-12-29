// @vitest-environment node
// Lending and returning games against a real database.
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

describe("loans against a real database", () => {
  let db: TestDb;
  let session = "";
  let route: typeof import("@/app/api/games/[id]/loan/route");
  let loans: typeof import("@/lib/loans");
  let players: typeof import("@/lib/players");

  beforeAll(async () => {
    db = await createTestDb();
    route = await import("@/app/api/games/[id]/loan/route");
    loans = await import("@/lib/loans");
    players = await import("@/lib/players");
    const auth = await import("@/lib/auth");
    const manager = await db.prisma.user.create({
      data: { email: "manager@example.test", role: "manager", passwordHash: "h" },
    });
    session = (await auth.createSession(manager.id, "h"))!;
  });

  beforeEach(async () => {
    cookieJar.set("session_id", session);
    await db.prisma.collection.deleteMany();
    await db.prisma.game.deleteMany();
    await db.prisma.player.deleteMany();
    for (const id of ["azul", "catan", "sold", "wanted"]) {
      await db.prisma.game.create({ data: { id, name: id, lastScraped: new Date() } });
    }
    await db.prisma.player.create({ data: { id: "robin", displayName: "Robin" } });
    await db.prisma.player.create({ data: { id: "kim", displayName: "Kim" } });
    await db.prisma.collection.create({
      data: {
        id: "main", name: "Main", isPrimary: true,
        games: { create: [{ gameId: "azul" }, { gameId: "catan" }, { gameId: "sold", removedAt: new Date(), notes: "n" }] },
      },
    });
    await db.prisma.collection.create({
      data: { id: "party", name: "Party", slug: "party", isPublic: true, games: { create: [{ gameId: "azul" }, { gameId: "wanted" }] } },
    });
  });

  afterAll(() => db.cleanup());

  const send = async (method: "POST" | "PATCH", id: string, body: object) => {
    const request = new NextRequest(`http://localhost/api/games/${id}/loan`, { method, body: JSON.stringify(body) });
    const response = await route[method](request, { params: Promise.resolve({ id }) });
    return { status: response.status, ...(await response.json()) };
  };
  const lend = (id: string, body: object = {}) =>
    send("POST", id, { playerId: "robin", lentAt: "2026-12-01", note: " handle with care ", ...body });

  // ============================================================================
  // Lending and returning
  // ============================================================================

  it("lends a game, corrects it, takes it back and undoes that", async () => {
    expect((await lend("azul")).status).toBe(200);
    expect(await loans.getLoansOfGame("azul")).toEqual([
      { playerId: "robin", to: "Robin", lentAt: "2026-12-01", returnedAt: null, note: "handle with care" },
    ]);

    await send("PATCH", "azul", { playerId: "kim", lentAt: "2026-12-02", note: "" });
    expect((await loans.getOpenLoans()).get("azul")).toMatchObject({ to: "Kim", lentAt: "2026-12-02", note: null });

    await send("PATCH", "azul", { returnedAt: "2026-12-20" });
    expect((await loans.getOpenLoans()).size).toBe(0);
    expect(await loans.getLoansOfGame("azul")).toMatchObject([{ returnedAt: "2026-12-20" }]);

    await send("PATCH", "azul", { returnedAt: null });
    expect((await loans.getOpenLoans()).has("azul")).toBe(true);
  });

  it("keeps a game with one person at a time, whoever asks first", async () => {
    const results = await Promise.all([lend("azul"), lend("azul", { playerId: "kim" })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)!.error).toBe("This game is already lent out");

    // Nor can an old loan be reopened while another is open
    await send("PATCH", "azul", { returnedAt: "2026-12-20" });
    await lend("azul", { lentAt: "2026-12-21" });
    expect((await send("PATCH", "azul", { returnedAt: null })).status).toBe(409);
    const history = await loans.getLoansOfGame("azul");
    expect(history.map((loan) => loan.returnedAt)).toEqual([null, "2026-12-20"]);
  });

  it("never records a return before the loan", async () => {
    await lend("azul", { lentAt: "2026-12-10" });
    await send("PATCH", "azul", { returnedAt: "2026-12-09" });
    expect(await loans.getLoansOfGame("azul")).toMatchObject([{ returnedAt: "2026-12-10" }]);
  });

  it("lends only what the collection holds", async () => {
    expect((await lend("sold")).status).toBe(409);
    expect((await lend("wanted")).status).toBe(409);
    expect((await send("PATCH", "azul", { returnedAt: "2026-12-20" })).status).toBe(409);
  });

  it.each([{ playerId: null }, { playerId: "nobody" }, { lentAt: "" }, { lentAt: "2026-02-30" }, { note: "x".repeat(501) }])(
    "refuses %j",
    async (body) => {
      expect((await lend("azul", body)).status).toBe(400);
      expect(await db.prisma.loan.count()).toBe(0);
    }
  );

  // ============================================================================
  // Elsewhere
  // ============================================================================

  it("keeps lent games out of the pickers", async () => {
    await lend("azul");
    const pick = await import("@/app/api/pick/route");
    const listPick = await import("@/app/api/lists/[slug]/pick/route");
    const ids = async (response: Response) =>
      (await response.json()).games.map((game: { id: string }) => game.id).sort();

    expect(await ids(await pick.GET())).toEqual(["catan", "wanted"]);
    const request = new NextRequest("http://localhost/api/lists/party/pick");
    expect(await ids(await listPick.GET(request, { params: Promise.resolve({ slug: "party" }) }))).toEqual(["wanted"]);
  });

  it("follows a merged player, and keeps the name of a deleted one", async () => {
    await lend("azul");
    await players.mergePlayers("robin", "kim");
    expect((await loans.getOpenLoans()).get("azul")).toMatchObject({ playerId: "kim", to: "Kim" });

    await players.updatePlayer("kim", { displayName: "Kimberly" });
    await players.deletePlayer("kim");
    expect((await loans.getOpenLoans()).get("azul")).toMatchObject({ playerId: null, to: "Kimberly" });
  });

  it("goes with a deleted game, which says so first", async () => {
    await lend("azul");
    const { deleteGame, getGameDeletion } = await import("@/lib/delete-game");
    const user = { id: "x", role: "admin" };
    expect(await getGameDeletion("azul", user)).toMatchObject({ loans: 1 });
    await deleteGame("azul", user, 0);
    expect(await db.prisma.loan.count()).toBe(0);
  });

  it("is in the export", async () => {
    await lend("azul");
    const { getExportGames } = await import("@/lib/export");
    const games = await getExportGames();
    expect(games.find((game) => game.bggId === "azul")).toMatchObject({ lentTo: "Robin", lentAt: "2026-12-01" });
    expect(games.find((game) => game.bggId === "catan")).toMatchObject({ lentTo: null, lentAt: null });
  });

  it("names nobody to visitors", async () => {
    await lend("azul");
    vi.doMock("@/lib/cookies.server", () => ({ getServerUIPreferences: async () => ({}) }));
    const pages = {
      home: (await import("@/app/(main)/page")).default,
      list: (await import("@/app/(main)/lists/[slug]/page")).default,
      game: (await import("@/app/(main)/game/[id]/page")).default,
    };
    const render = async () => [
      JSON.stringify(await pages.home()),
      JSON.stringify(await pages.list({ params: Promise.resolve({ slug: "party" }), searchParams: Promise.resolve({}) })),
      JSON.stringify(await pages.game({ params: Promise.resolve({ id: "azul" }), searchParams: Promise.resolve({}) })),
    ];

    for (const page of await render()) expect(page).toContain("Robin");
    cookieJar.clear();
    for (const page of await render()) expect(page).not.toContain("Robin");
  });
});
