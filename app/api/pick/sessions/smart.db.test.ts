// @vitest-environment node
// Decks, "must play" and the tie-break, against a real database.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { createTestDb, type TestDb } from "@/test/db";
import { DECK_SIZE } from "@/lib/picker";

vi.unmock("@/lib/prisma");
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn(), requireAdmin: vi.fn(), requireAuth: vi.fn() }));

const GAMES = Array.from({ length: DECK_SIZE + 5 }, (_, i) => `g${i}`);

interface Player {
  id: string;
  cookie: string;
}

describe("smarter pick sessions", () => {
  let db: TestDb;
  let lib: typeof import("@/lib/pick-sessions");
  let auth: typeof import("@/lib/auth");
  let routes: Awaited<ReturnType<typeof importRoutes>>;

  async function importRoutes() {
    return {
      sessions: await import("./route"),
      session: await import("./[code]/route"),
      join: await import("./[code]/join/route"),
      start: await import("./[code]/start/route"),
      vote: await import("./[code]/vote/route"),
      end: await import("./[code]/end/route"),
      tiebreak: await import("./[code]/tiebreak/route"),
      results: await import("./[code]/results/route"),
    };
  }

  beforeAll(async () => {
    db = await createTestDb();
    lib = await import("@/lib/pick-sessions");
    auth = await import("@/lib/auth");
    routes = await importRoutes();
    await db.prisma.collection.updateMany({
      where: { isPrimary: true },
      data: { id: "main", name: "Main" },
    });
    for (const id of GAMES) {
      await db.prisma.game.create({
        data: { id, name: `Game ${id}`, collections: { create: { collectionId: "main" } } },
      });
    }
    await db.prisma.gamePlay.create({ data: { gameId: "g1", playedAt: new Date("2020-01-01") } });
  });

  afterAll(() => db.cleanup());

  beforeEach(() => {
    lib.resetCreationLimiter();
    vi.mocked(auth.getCurrentUser).mockResolvedValue(null);
  });

  // ==========================================================================
  // Helpers
  // ==========================================================================

  function request(cookie?: string, body?: unknown) {
    return new NextRequest("http://localhost/", {
      method: body === undefined ? "GET" : "POST",
      headers: cookie ? { cookie } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  const params = (code: string) => ({ params: Promise.resolve({ code }) });
  const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0];

  const create = (body: object = {}) =>
    routes.sessions.POST(
      request(undefined, { hostName: "Ann", filters: {}, gameIds: GAMES.slice(0, 3), ...body })
    );

  it("leaves out a previously owned game sent by an old tab", async () => {
    await db.prisma.game.create({
      data: { id: "sold", name: "Sold", collections: { create: { collectionId: "main", removedAt: new Date() } } },
    });

    const res = await create({ gameIds: ["g0", "sold", "g2"] });

    expect(res.status).toBe(200);
    const session = await db.prisma.pickSession.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(JSON.parse(session.gameIdsJson).sort()).toEqual(["g0", "g2"]);
  });

  async function join(code: string, playerName: string): Promise<Player> {
    const res = await routes.join.POST(request(undefined, { playerName }), params(code));
    return { id: (await res.json()).player.id, cookie: cookieOf(res) };
  }

  async function act(
    action: "start" | "vote" | "end" | "tiebreak",
    code: string,
    player: Player,
    body: object = {}
  ) {
    const res = await routes[action].POST(
      request(player.cookie, { playerId: player.id, ...body }),
      params(code)
    );
    return res.status;
  }

  async function started(guests = ["Bob"], body: object = {}) {
    const res = await create(body);
    const data = await res.json();
    const code: string = data.session.code;
    const host = { id: data.playerId as string, cookie: cookieOf(res) };
    const others = [];
    for (const name of guests) others.push(await join(code, name));
    await act("start", code, host);
    return { code, host, others };
  }

  const view = async (code: string, player?: Player) =>
    (await routes.session.GET(request(player?.cookie), params(code))).json();
  const results = async (code: string) =>
    (await routes.results.GET(request(), params(code))).json();
  const vote = (code: string, player: Player, gameId: string, decision = "like") =>
    act("vote", code, player, { gameId, decision });
  const ids = (data: { games: { id: string }[] }) => data.games.map((g) => g.id);

  // ==========================================================================
  // Deck
  // ==========================================================================

  describe("deck", () => {
    it("refuses more cards than a deck holds, and a wrong match count", async () => {
      expect((await create({ gameIds: GAMES })).status).toBe(400);
      expect((await create({ matched: 1 })).status).toBe(400);
      expect((await create({ matched: "many" })).status).toBe(400);
      // Solo history records whatever a lucky pick drew from
      expect((await create({ gameIds: GAMES, type: "solo", winnerGameId: "g0" })).status).toBe(200);
    });

    it("gives everyone, late joiners included, the same games in a stable order", async () => {
      const gameIds = GAMES.slice(0, DECK_SIZE);
      const { code, host, others } = await started(["Bob"], { gameIds, matched: 25 });
      await vote(code, host, gameIds[0]);
      const late = await join(code, "Cat");

      const views = await Promise.all([host, others[0], late].map((p) => view(code, p)));
      for (const data of views) expect(ids(data).sort()).toEqual([...gameIds].sort());
      expect(ids(views[0])).not.toEqual(ids(views[1]));
      expect(ids(await view(code, late))).toEqual(ids(views[2]));
      expect(views[0].session.filters.matched).toBe(25);
    });

    it("shows what the play history says to signed-in viewers only", async () => {
      const { code, host } = await started();
      const reasons = async () =>
        Object.fromEntries(
          (await view(code, host)).games.map((g: { id: string; reasons: string[] }) => [g.id, g.reasons])
        );

      expect(await reasons()).toMatchObject({ g0: [], g1: [] });
      vi.mocked(auth.getCurrentUser).mockResolvedValue({ id: "u" } as never);
      expect(await reasons()).toMatchObject({ g0: ["No plays logged"], g1: ["Not played lately"] });
    });

    it("keeps a session readable with malformed optional fields", async () => {
      const { code, host } = await started();
      await db.prisma.pickSession.update({ where: { code }, data: { filtersJson: "{" } });
      await db.prisma.game.update({ where: { id: "g0" }, data: { categories: "null", mechanics: "[" } });
      const response = await view(code, host);
      expect(response.session.filters).toEqual({});
      expect(response.games).toContainEqual(expect.objectContaining({ id: "g0", categories: [], mechanics: [] }));
    });

    it("still serves and finishes a session made with the old filters", async () => {
      const { code, host } = await started();
      await db.prisma.pickSession.update({
        where: { code },
        data: {
          filtersJson: JSON.stringify({ players: 4, time: "quick", categories: [] }),
          gameIdsJson: JSON.stringify(GAMES),
        },
      });
      expect((await view(code, host)).games).toHaveLength(GAMES.length);
      expect(await vote(code, host, "g24")).toBe(200);
      expect(await act("end", code, host)).toBe(200);
    });
  });

  // ==========================================================================
  // Must play
  // ==========================================================================

  describe("must play", () => {
    it("allows two per player, also when sent at once", async () => {
      const { code, host, others } = await started();
      const sent = await Promise.all(["g0", "g1", "g2"].map((id) => vote(code, host, id, "pick")));
      expect(sent.sort()).toEqual([200, 200, 409]);
      expect((await view(code, host)).me.mustPlayIds).toHaveLength(2);
      // Another player has their own two
      expect(await vote(code, others[0], "g0", "pick")).toBe(200);
    });
  });

  // ==========================================================================
  // Tie-break
  // ==========================================================================

  /** Everyone likes g0 and g1; the host ends the session */
  async function tied(guests = ["Bob", "Cat"]) {
    const session = await started(guests);
    for (const player of [session.host, ...session.others]) {
      await vote(session.code, player, "g0");
      await vote(session.code, player, "g1");
    }
    expect(await act("end", session.code, session.host)).toBe(200);
    return session;
  }

  const tb = (code: string, player: Player, action: string, gameId?: string) =>
    act("tiebreak", code, player, { action, gameId });

  describe("tie-break", () => {
    it("is offered for a tie, and only the host starts or ends it", async () => {
      const { code, host, others } = await tied();
      expect((await results(code)).tieBreak).toMatchObject({ status: "available" });
      expect(await tb(code, others[0], "start")).toBe(403);
      expect(await tb(code, others[0], "end")).toBe(403);
      expect(await tb(code, host, "vote", "g0")).toBe(409);
      expect(await tb(code, host, "end")).toBe(409);
      expect(await tb(code, host, "dance")).toBe(400);
      expect(await tb(code, { id: host.id, cookie: "" }, "start")).toBe(401);
      expect(await tb(code, host, "start")).toBe(200);
      expect(await tb(code, host, "start")).toBe(200);
      expect((await results(code)).tieBreak).toMatchObject({ status: "open", counts: null });
    });

    it("takes one vote each and closes when everyone who swiped has voted", async () => {
      const { code, host, others } = await tied();
      await tb(code, host, "start");
      expect(await tb(code, host, "vote", "g2")).toBe(400);
      const twice = await Promise.all([tb(code, host, "vote", "g1"), tb(code, host, "vote", "g0")]);
      expect(twice.sort()).toEqual([200, 409]);
      await Promise.all(others.map((p) => tb(code, p, "vote", "g1")));

      const final = await results(code);
      expect(final.tieBreak).toMatchObject({ status: "done", winnerId: "g1" });
      expect(final.tieBreak.votedPlayerIds).toHaveLength(3);
      const list = final.unanimousMatches;
      expect(list[0].id).toBe("g1");
      expect((await db.prisma.pickSession.findUniqueOrThrow({ where: { code } })).winnerGameId).toBe("g1");
      expect(await tb(code, others[0], "vote", "g0")).toBe(409);
    });

    it("can be ended by the host with a player missing", async () => {
      const { code, host, others } = await tied();
      await tb(code, host, "start");
      await tb(code, others[0], "vote", "g0");
      expect(await tb(code, host, "end")).toBe(200);
      expect((await results(code)).tieBreak).toMatchObject({
        status: "done",
        winnerId: "g0",
        counts: { g0: 1, g1: 0 },
      });
    });

    it("keeps the drawn order when still level", async () => {
      const { code, host } = await tied();
      const drawn = (await results(code)).unanimousMatches[0].id;
      await tb(code, host, "start");
      await tb(code, host, "end");
      expect((await results(code)).tieBreak.winnerId).toBe(drawn);
    });

    it("passes to a connected player only while a tie-break is open", async () => {
      const { code, host, others } = await tied();
      const online = (id: string) => id === others[0].id;
      expect(await lib.transferHost(code, online)).toBe(false);
      await tb(code, host, "start");
      expect(await lib.transferHost(code, online)).toBe(true);
      expect(await tb(code, others[0], "end")).toBe(200);
    });

    /** As if the session had ended long ago */
    const age = (code: string) =>
      db.prisma.pickSession.update({
        where: { code },
        data: { completedAt: new Date(Date.now() - lib.TIE_WINDOW_MS - 1000) },
      });

    it("is not offered for an old session, whose host role stays put", async () => {
      const { code, host, others } = await tied();
      // Stored as before this change: likes only, no tie-break
      const before = await db.prisma.pickSession.findUniqueOrThrow({ where: { code } });
      await age(code);
      expect((await results(code)).tieBreak).toBeNull();
      expect(await tb(code, host, "start")).toBe(409);
      expect(await lib.transferHost(code, (id) => id === others[0].id)).toBe(false);
      const after = await db.prisma.pickSession.findUniqueOrThrow({ where: { code } });
      expect(after.finalResultsJson).toBe(before.finalResultsJson);
      expect(after.winnerGameId).toBe(before.winnerGameId);
    });

    it("closes a tie-break left open, with the votes it got", async () => {
      const { code, host, others } = await tied();
      await tb(code, host, "start");
      await tb(code, others[0], "vote", "g1");
      await age(code);
      expect(await tb(code, others[1], "vote", "g0")).toBe(409);
      expect(await lib.transferHost(code, (id) => id === others[0].id)).toBe(false);
      expect((await results(code)).tieBreak).toMatchObject({ status: "done", winnerId: "g1" });
      expect((await db.prisma.pickSession.findUniqueOrThrow({ where: { code } })).winnerGameId).toBe("g1");
    });

    it("gives a vote to those who swiped, and expects only theirs", async () => {
      const session = await started(["Bob", "Idle"]);
      const [bob, idle] = session.others;
      for (const player of [session.host, bob]) {
        await vote(session.code, player, "g0");
        await vote(session.code, player, "g1");
      }
      await act("end", session.code, session.host);
      await tb(session.code, session.host, "start");
      expect((await results(session.code)).tieBreak.voterIds.sort()).toEqual(
        [session.host.id, bob.id].sort()
      );
      expect(await tb(session.code, idle, "vote", "g0")).toBe(403);
      await tb(session.code, session.host, "vote", "g0");
      await tb(session.code, bob, "vote", "g0");
      expect((await results(session.code)).tieBreak.status).toBe("done");
    });

    it("is not offered without a tie, and the host role stays put", async () => {
      const { code, host, others } = await started();
      await vote(code, host, "g0");
      await act("end", code, host);
      expect((await results(code)).tieBreak).toBeNull();
      expect(await tb(code, host, "start")).toBe(409);
      expect(await lib.transferHost(code, (id) => id === others[0].id)).toBe(false);
    });
  });
});
