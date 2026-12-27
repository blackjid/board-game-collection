// @vitest-environment node
// Route handlers against a real throwaway SQLite database: transactions and
// concurrent ends can't be proven with a mocked Prisma client.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { AuthError } from "@/lib/http-error";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { NextRequest } from "next/server";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

vi.unmock("@/lib/prisma");
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn(), requireAdmin: vi.fn(), requireAuth: vi.fn() }));

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");

describe("pick session routes", () => {
  let dir: string;
  let prisma: typeof import("@/lib/prisma").default;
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
      complete: await import("./[code]/complete/route"),
      end: await import("./[code]/end/route"),
      results: await import("./[code]/results/route"),
    };
  }

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "pick-db-"));
    const url = `file:${path.join(dir, "test.db")}`;

    const db = await new PrismaLibSql({ url }).connect();
    for (const name of readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort()) {
      await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
    await db.executeScript(
      `INSERT INTO Game(id,name,updatedAt) VALUES('g1','One',0),('g2','Two',0),('g3','Other',0),('secret','Hidden',0);
       UPDATE Collection SET id='main', name='Main' WHERE isPrimary=1;
       INSERT INTO Collection(id,name,shareToken,updatedAt) VALUES('private','Private','tok',0);
       INSERT INTO CollectionGame(id,collectionId,gameId) VALUES('c1','main','g1'),('c2','main','g2'),('c3','main','g3'),('c4','private','secret');`
    );
    await db.dispose();

    vi.stubEnv("DATABASE_URL", url);
    prisma = (await import("@/lib/prisma")).default;
    lib = await import("@/lib/pick-sessions");
    auth = await import("@/lib/auth");
    routes = await importRoutes();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    vi.mocked(auth.getCurrentUser).mockResolvedValue(null);
    vi.mocked(auth.requireAdmin).mockRejectedValue(new AuthError("Unauthorized"));
  });

  // ==========================================================================
  // Helpers
  // ==========================================================================

  interface Player {
    id: string;
    cookie: string;
  }

  function request(url: string, cookie?: string, body?: unknown) {
    return new NextRequest(`http://localhost${url}`, {
      method: body === undefined ? "GET" : "POST",
      headers: cookie ? { cookie } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  const params = (code: string) => ({ params: Promise.resolve({ code }) });
  const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0];

  async function create() {
    const res = await routes.sessions.POST(
      request("/", undefined, { hostName: "Ann", filters: {}, gameIds: ["g1", "g2"] })
    );
    const data = await res.json();
    return { code: data.session.code as string, host: { id: data.playerId, cookie: cookieOf(res) }, res };
  }

  async function join(code: string, playerName: string, cookie?: string) {
    const res = await routes.join.POST(request("/", cookie, { playerName }), params(code));
    const data = await res.json();
    return { res, data, player: res.ok ? { id: data.player.id, cookie: cookieOf(res) } : null };
  }

  async function act(
    action: "start" | "vote" | "complete" | "end",
    code: string,
    player: Player,
    body: object = {}
  ) {
    const res = await routes[action].POST(
      request("/", player.cookie, { playerId: player.id, ...body }),
      params(code)
    );
    return { status: res.status, data: await res.json() };
  }

  const like = (gameId: string) => ({ gameId, decision: "like" });

  async function started() {
    const { code, host } = await create();
    const guest = (await join(code, "Bob")).player!;
    expect((await act("start", code, host)).status).toBe(200);
    return { code, host, guest };
  }

  const results = async (code: string) =>
    (await routes.results.GET(request("/"), params(code))).json();

  // ==========================================================================
  // Identity
  // ==========================================================================

  describe("identity", () => {
    it("sets an httpOnly, SameSite=Lax cookie and stores only a hash", async () => {
      const { code, host, res } = await create();
      const header = res.headers.get("set-cookie")!;
      expect(header).toContain(`pick_${code}=`);
      expect(header).toMatch(/HttpOnly/i);
      expect(header).toMatch(/SameSite=Lax/i);

      const secret = host.cookie.split("=")[1];
      const stored = await prisma.pickSessionPlayer.findUniqueOrThrow({ where: { id: host.id } });
      expect(stored.secretHash).toBe(lib.hashSecret(secret));
      expect(stored.secretHash).not.toContain(secret);
    });

    it("never returns secrets or hashes", async () => {
      const { code, host } = await create();
      const guest = await join(code, "Bob");
      vi.mocked(auth.requireAdmin).mockResolvedValue({ role: "admin" } as never);
      const bodies = [
        guest.data,
        await (await routes.session.GET(request("/", host.cookie), params(code))).json(),
        await (await routes.sessions.GET()).json(),
        (await act("start", code, host)).data,
        (await act("end", code, host)).data,
        await results(code),
      ];
      const text = JSON.stringify(bodies);
      expect(text).not.toContain("secretHash");
      expect(text).not.toContain(host.cookie.split("=")[1]);
      expect(text).not.toContain(lib.hashSecret(host.cookie.split("=")[1]));
    });

    it("rejects a taken name without its secret and allows a rejoin with it", async () => {
      const { code, host } = await create();

      const stranger = await join(code, "ann");
      expect(stranger.res.status).toBe(409);
      expect(stranger.data.error).toContain("already taken");

      const rejoin = await join(code, "Ann", host.cookie);
      expect(rejoin.data.isRejoining).toBe(true);
      expect(rejoin.data.player.id).toBe(host.id);
    });

    it("keeps both identities when two players share a browser", async () => {
      const { code, host } = await create();
      const second = (await join(code, "Bob", host.cookie)).player!;
      const both = second.cookie;

      expect((await act("start", code, { id: host.id, cookie: both })).status).toBe(200);
      expect((await join(code, "Ann", both)).data.player.id).toBe(host.id);
    });

    it("lists sessions for admins only", async () => {
      expect((await routes.sessions.GET()).status).toBe(401);
      vi.mocked(auth.requireAdmin).mockRejectedValue(new AuthError("Forbidden"));
      expect((await routes.sessions.GET()).status).toBe(403);
      vi.mocked(auth.requireAdmin).mockResolvedValue({ role: "admin" } as never);
      expect((await routes.sessions.GET()).status).toBe(200);
    });
  });

  // ==========================================================================
  // Names, shared devices and visibility
  // ==========================================================================

  describe("names", () => {
    it("trims and caps names, and rejects empty ones", async () => {
      const res = await routes.sessions.POST(
        request("/", undefined, { hostName: `  ${"a".repeat(50)}  `, gameIds: ["g1"], filters: {} })
      );
      const data = await res.json();
      expect(data.session.hostName).toBe("a".repeat(30));
      expect((await join(data.session.code, "  Bob  ")).data.player.name).toBe("Bob");
      expect((await join(data.session.code, "   ")).res.status).toBe(400);
      const blank = await routes.sessions.POST(
        request("/", undefined, { hostName: "  ", gameIds: ["g1"], filters: {} })
      );
      expect(blank.status).toBe(400);
    });

    it("refuses a 21st player on one device without evicting the host", async () => {
      const { code, host } = await create();
      let cookie = host.cookie;
      for (let i = 1; i < 20; i++) cookie = (await join(code, `p${i}`, cookie)).player!.cookie;

      const full = await join(code, "one too many", cookie);
      expect(full.res.status).toBe(409);
      expect(full.data.error).toContain("20 names");
      expect((await join(code, "Ann", cookie)).data.player.id).toBe(host.id);
    });
  });

  describe("visibility", () => {
    const make = async (body: object) =>
      routes.sessions.POST(request("/", undefined, { hostName: "Eve", filters: {}, ...body }));
    const gamesOf = async (res: Response) => {
      const { code } = (await res.json()).session;
      const data = await (await routes.session.GET(request("/"), params(code))).json();
      return data.games.map((g: { id: string }) => g.id);
    };

    it("does not let an anonymous visitor read a private list's game", async () => {
      expect((await make({ gameIds: ["secret"] })).status).toBe(403);
      expect((await make({ gameIds: ["secret"], shareToken: "wrong" })).status).toBe(403);
      expect((await make({ gameIds: ["g1"], type: "solo", winnerGameId: "secret" })).status).toBe(403);
      expect(await gamesOf(await make({ gameIds: ["g1", "secret"] }))).toEqual(["g1"]);
    });

    it("lets a share token holder pick from the shared list", async () => {
      expect(await gamesOf(await make({ gameIds: ["secret"], shareToken: "tok" }))).toEqual(["secret"]);
    });
  });

  // ==========================================================================
  // Rejected actions
  // ==========================================================================

  describe("authorization", () => {
    it.each(["start", "vote", "complete", "end"] as const)(
      "%s rejects a missing, wrong or borrowed secret",
      async (action) => {
        const { code, host, guest } = await started();
        const other = await create();
        const attempts = [
          { id: host.id, cookie: "" },
          { id: host.id, cookie: `pick_${code}=wrong` },
          { id: host.id, cookie: guest.cookie }, // another player of this session
          { id: host.id, cookie: `pick_${code}=${other.host.cookie.split("=")[1]}` },
        ];
        for (const attempt of attempts) {
          expect((await act(action, code, attempt, like("g1"))).status).toBe(401);
        }
      }
    );

    it("rejects a game that is not in the session", async () => {
      const { code, host } = await started();
      expect((await act("vote", code, host, like("g3"))).status).toBe(400);
      expect(await prisma.pickSessionVote.count({ where: { playerId: host.id } })).toBe(0);
    });

    it("rejects an invalid decision", async () => {
      const { code, host } = await started();
      expect((await act("vote", code, host, { gameId: "g1", decision: "yes" })).status).toBe(400);
    });

    it("rejects votes, completion and end before the start", async () => {
      const { code, host } = await create();
      for (const action of ["vote", "complete", "end"] as const) {
        expect((await act(action, code, host, like("g1"))).status).toBe(409);
      }
    });

    it("lets only the host start and end", async () => {
      const { code, host } = await create();
      const guest = (await join(code, "Bob")).player!;
      expect((await act("start", code, guest)).status).toBe(403);
      await act("start", code, host);
      expect((await act("end", code, guest)).status).toBe(403);
    });

    it("rejects votes after the player or the session is done", async () => {
      const { code, host, guest } = await started();
      await act("complete", code, guest);
      expect((await act("vote", code, guest, like("g1"))).status).toBe(409);
      await act("end", code, host);
      expect((await act("vote", code, host, like("g1"))).status).toBe(409);
      expect((await join(code, "Cat")).res.status).toBe(400);
    });
  });

  // ==========================================================================
  // Phase, progress and ending
  // ==========================================================================

  describe("state", () => {
    it("reports the start time, progress and the caller's votes", async () => {
      const { code, guest } = await started();
      const vote = await act("vote", code, guest, like("g2"));
      expect(vote.data.session.players[1].progress).toBe(1);

      const data = await (await routes.session.GET(request("/", guest.cookie), params(code))).json();
      expect(data.session.startedAt).toBeTruthy();
      expect(data.me).toEqual({ playerId: guest.id, votedGameIds: ["g2"], mustPlayIds: [] });

      const visitor = await (await routes.session.GET(request("/"), params(code))).json();
      expect(visitor.me).toBeNull();
    });

    it("ends automatically when the last player finishes", async () => {
      const { code, host, guest } = await started();
      await act("vote", code, host, like("g1"));
      await act("vote", code, host, like("g2"));
      await act("vote", code, guest, like("g1"));
      const last = await act("vote", code, guest, { gameId: "g2", decision: "skip" });

      expect(last.data.session.status).toBe("completed");
      const final = await results(code);
      expect(final.unanimousMatches.map((g: { id: string }) => g.id)).toEqual(["g1"]);
    });

    it("does not redraw a winner when stored results are unreadable", async () => {
      const { code, host } = await started();
      await act("end", code, host);
      const row = { id: "g1", likes: 1, picks: 0, skips: 0, likedBy: ["A"], pickedBy: [], isUnanimous: false };
      const saved = (rankedResults: unknown[], tieBreak?: unknown) =>
        JSON.stringify({ unanimousMatches: [], rankedResults, tieBreak });
      const damaged = [
        "{",
        "null",
        saved([null]),
        saved([{ id: "g1" }]),
        saved([{ ...row, likedBy: null }]),
        saved([row], null),
        saved([row], { gameIds: ["g1", "g2"], votes: {} }),
        saved([row], { gameIds: ["g1", "g2"], votes: {}, winnerId: "other" }),
        saved([row], { gameIds: ["g1", "g2"], votes: { p1: 5 }, winnerId: null }),
      ];
      for (const finalResultsJson of damaged) {
        // Past the tie window, where an open tie-break would be decided and saved
        await prisma.pickSession.update({
          where: { code },
          data: { finalResultsJson, winnerGameId: "g2", completedAt: new Date(0) },
        });
        const response = await routes.results.GET(request("/"), params(code));
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({ error: "Saved results are unavailable" });
        expect(await prisma.pickSession.findUnique({ where: { code } })).toMatchObject({
          finalResultsJson, winnerGameId: "g2",
        });
      }
    });

    it("rolls back completion if the stored game list cannot be read", async () => {
      const { code, host } = await started();
      await prisma.pickSession.update({ where: { code }, data: { gameIdsJson: "broken" } });
      expect((await act("end", code, host)).status).toBe(409);
      expect(await prisma.pickSession.findUnique({ where: { code } })).toMatchObject({
        status: "active", finalResultsJson: null,
      });
    });

    it("ends once under concurrent and repeated ends, so ties never reshuffle", async () => {
      const { code, host, guest } = await started();
      // g1 and g2 tie
      await act("vote", code, host, like("g1"));
      await act("vote", code, guest, like("g2"));

      const random = vi.spyOn(Math, "random");
      const ends = await Promise.all(Array.from({ length: 5 }, () => act("end", code, host)));
      expect(ends.map((e) => e.status)).toEqual([200, 200, 200, 200, 200]);
      expect(random).toHaveBeenCalledTimes(1); // two games, shuffled once

      const stored = await prisma.pickSession.findUniqueOrThrow({ where: { code } });
      await act("end", code, host);
      await lib.endSession(code, [host.cookie.split("=")[1]]);
      expect(await prisma.pickSession.findUniqueOrThrow({ where: { code } })).toEqual(stored);
      expect(random).toHaveBeenCalledTimes(1);
      random.mockRestore();
    });

    it("finishes once when the last players complete at the same time", async () => {
      const { code, host, guest } = await started();
      const [a, b] = await Promise.all([
        act("complete", code, host),
        act("complete", code, guest),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      const session = await prisma.pickSession.findUniqueOrThrow({ where: { code } });
      expect(session.status).toBe("completed");
      expect(session.finalResultsJson).toBeTruthy();
    });

    it("creates one player for concurrent joins with the same name", async () => {
      const { code } = await create();
      const joins = await Promise.all([join(code, "Bob"), join(code, "bob")]);
      expect(joins.map((j) => j.res.status).sort()).toEqual([200, 409]);
    });
  });

  // ==========================================================================
  // Host handover
  // ==========================================================================

  describe("results", () => {
    it("are not available while the session is active", async () => {
      const { code, host } = await started();
      await act("vote", code, host, like("g1"));
      expect((await routes.results.GET(request("/"), params(code))).status).toBe(409);
    });

    it("count unanimity among players who voted", async () => {
      const { code, host } = await started(); // Bob never votes
      await act("vote", code, host, like("g1"));
      await act("end", code, host);
      const final = await results(code);
      expect(final.session).toMatchObject({ totalPlayers: 2, totalVoters: 1 });
      expect(final.unanimousMatches.map((g: { id: string }) => g.id)).toEqual(["g1"]);
    });
  });

  describe("transferHost", () => {
    it("moves the role to the longest-joined connected player, once", async () => {
      const { code, host, guest } = await started();
      const cat = (await join(code, "Cat")).player!;
      const online = new Set([guest.id, cat.id]);
      const connected = (id: string) => online.has(id);

      const changes = await Promise.all([
        lib.transferHost(code, connected),
        lib.transferHost(code, connected),
      ]);
      expect(changes).toEqual([true, false]);

      const hosts = (await lib.getSnapshot(code)).players.filter((p) => p.isHost);
      expect(hosts.map((p) => p.id)).toEqual([guest.id]);
      expect((await act("end", code, host)).status).toBe(403);
      expect((await act("end", code, guest)).status).toBe(200);
    });

    it("keeps the role when the host is connected or nobody else is", async () => {
      const { code, host, guest } = await started();
      expect(await lib.transferHost(code, () => true)).toBe(false);
      expect(await lib.transferHost(code, () => false)).toBe(false);
      expect(await lib.transferHost(code, (id) => id === host.id || id === guest.id)).toBe(false);
    });
  });

  describe("secretsFromHeader", () => {
    it("reads only this session's cookie", () => {
      expect(lib.secretsFromHeader("a=1; pick_ABC=x.y; pick_DEF=z", "abc")).toEqual(["x", "y"]);
      expect(lib.secretsFromHeader(undefined, "abc")).toEqual([]);
    });
  });
});
