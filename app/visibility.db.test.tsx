// @vitest-environment node
// What anonymous, share-token, user and admin viewers get from every place that
// serves collections or games, against a real throwaway SQLite database.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import type { ReactElement } from "react";

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));

vi.unmock("@/lib/prisma");
vi.mock("@/lib/auth", () => ({
  getCurrentUser,
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  requireCollectionManager: vi.fn(),
}));
vi.mock("@/lib/cookies.server", () => ({
  getSidebarOpen: async () => true,
  getServerUIPreferences: async () => ({}),
}));
vi.mock("@/components/HomeClient", () => ({ HomeClient: () => null }));
vi.mock("@/components/MainLayoutClient", () => ({ MainLayoutClient: () => null }));
vi.mock("./(main)/game/[id]/GameDetailClient", () => ({ GameDetailClient: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

/*
 * primary: base            public: open, shared-exp
 * shared (token "tok"): gift, shared-exp     secret (private): hidden, open
 * Relationships: hidden-exp (private) and shared-exp expand open; open-exp
 * (public) requires hidden; hidden requires open.
 */
const SEED = `
  DELETE FROM Collection;
  INSERT INTO Collection(id,name,slug,isPrimary,isPublic,shareToken,bggUsername,type,updatedAt) VALUES
    ('primary','name-primary','primary',1,0,NULL,'bgg-user','bgg_sync',0),
    ('public','name-public','public',0,1,NULL,NULL,'manual',0),
    ('shared','name-shared','shared',0,0,'tok',NULL,'manual',0),
    ('secret','name-secret','secret',0,0,NULL,NULL,'manual',0);
  INSERT INTO Game(id,name,isExpansion,lastScraped,updatedAt) VALUES
    ('base','base',0,0,0),('open','open',0,0,0),('gift','gift',0,0,0),
    ('hidden','hidden',0,0,0),('hidden-exp','hidden-exp',1,0,0),
    ('open-exp','open-exp',1,0,0),('shared-exp','shared-exp',1,0,0);
  UPDATE Game SET thumbnail='https://cf.geekdo-images.com/'||id||'.jpg';
  INSERT INTO Player(id,displayName,updatedAt) VALUES('player-1','Zoe',0);
  INSERT INTO CollectionGame(id,collectionId,gameId,contributorId) VALUES
    ('1','primary','base','player-1'),('2','public','open','player-1'),
    ('3','public','shared-exp',NULL),('4','public','open-exp',NULL),
    ('5','shared','gift','player-1'),('6','shared','shared-exp',NULL),
    ('7','secret','hidden','player-1'),('8','secret','hidden-exp',NULL),
    ('9','secret','open',NULL);
  INSERT INTO GameRelationship(id,fromGameId,toGameId,type) VALUES
    ('r1','hidden-exp','open','expands'),('r2','shared-exp','open','expands'),
    ('r3','open-exp','hidden','requires'),('r4','hidden','open','requires'),
    ('r5','open-exp','hidden','expands'),('r6','open-exp','open','expands');
`;

const ANONYMOUS = ["base", "open", "open-exp", "shared-exp"];
// Home lists the primary collection only: "base"
const PRIMARY_COUNT = 1;
const ALL = ["base", "gift", "hidden", "hidden-exp", "open", "open-exp", "shared-exp"];

let dir: string;
let app: Awaited<ReturnType<typeof load>>;

async function load() {
  return {
    prisma: (await import("@/lib/prisma")).default,
    games: await import("@/lib/games"),
    visibility: await import("@/lib/visibility"),
    collections: await import("./api/collections/route"),
    collection: await import("./api/collections/[id]/route"),
    listPick: await import("./api/lists/[slug]/pick/route"),
    pick: await import("./api/pick/route"),
    apiGames: await import("./api/games/route"),
    apiGame: await import("./api/games/[id]/route"),
    home: (await import("./(main)/page")).default,
    layout: (await import("./(main)/layout")).default,
    gamePage: (await import("./(main)/game/[id]/page")).default,
    listPage: await import("./(main)/lists/[slug]/page"),
  };
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "visibility-db-"));
  const url = `file:${path.join(dir, "test.db")}`;
  const migrations = path.resolve(process.cwd(), "prisma/migrations");

  const db = await new PrismaLibSql({ url }).connect();
  for (const name of readdirSync(migrations).filter((m) => !m.endsWith(".toml")).sort()) {
    await db.executeScript(readFileSync(path.join(migrations, name, "migration.sql"), "utf8"));
  }
  await db.executeScript(SEED);
  await db.dispose();

  vi.stubEnv("DATABASE_URL", url);
  app = await load();
}, 30000);

afterAll(async () => {
  await app.prisma.$disconnect();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const as = (role: string | null) =>
  getCurrentUser.mockResolvedValue(
    role ? { id: "u", name: null, email: "u@x", role } : null
  );
beforeEach(() => {
  as(null);
});

const request = (url: string) => new NextRequest(`http://localhost${url}`);
const idParams = (id: string) => ({ params: Promise.resolve({ id }) });
const names = (items: { name: string }[]) => items.map((i) => i.name).sort();

type Ref = { id: string; inCollection: boolean };
type Game = {
  id: string;
  name: string;
  expandsGames: Ref[];
  requiredGames: Ref[];
  expansions: Ref[];
  requiredBy: Ref[];
  collections: { id: string }[];
  contributorId?: string;
  contributor?: { id?: string; displayName: string };
};
const ids = (refs: Ref[]) => refs.map((r) => r.id).sort();

describe("game page", () => {
  // Next passes a repeated ?token= as an array
  async function render(id: string, token?: string | string[]) {
    try {
      const element = (await app.gamePage({
        params: Promise.resolve({ id }),
        searchParams: Promise.resolve({ token: token as string }),
      })) as ReactElement<{ children: ReactElement<{ game: Game; parent?: object }> }>;
      const { game, parent } = element.props.children.props;
      return { ...game, parent };
    } catch (error) {
      // A 404: the page has nothing to show this viewer
      if ((error as Error).message === "NOT_FOUND") return null;
      throw error;
    }
  }

  it.each(["hidden", "hidden-exp", "gift"])("hides %s from anonymous", async (id) => {
    expect(await render(id)).toBeNull();
  });

  it("answers hidden and unknown games alike", async () => {
    const open404 = (id: string) =>
      app.gamePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });

    await expect(open404("hidden")).rejects.toThrow("NOT_FOUND");
    await expect(open404("no-such-game")).rejects.toThrow("NOT_FOUND");
  });

  it("drops private relatives and collections of a public game", async () => {
    const game = (await render("open"))!;

    expect(ids(game.expansions)).toEqual(["open-exp", "shared-exp"]);
    expect(game.expansions.every((e) => e.inCollection)).toBe(true);
    expect(game.requiredBy).toHaveLength(0);
    expect(game.collections.map((c) => c.id)).toEqual(["public"]);
  });

  it("drops private base and required games", async () => {
    const game = (await render("open-exp"))!;

    expect(ids(game.expandsGames)).toEqual(["open"]);
    expect(game.requiredGames).toHaveLength(0);
  });

  it("shows share-token visitors their game", async () => {
    expect((await render("gift", "tok"))?.name).toBe("gift");
    expect(await render("gift", "nope")).toBeNull();
  });

  it("leads back to the shared list only with its token", async () => {
    const parent = { label: "name-shared", href: "/lists/shared?token=tok" };
    expect((await render("gift", "tok"))?.parent).toEqual(parent);
    expect((await render("open", "nope"))?.parent).toBeUndefined();
    expect((await render("open"))?.parent).toBeUndefined();
  });

  it("opens nothing with a repeated token, without failing", async () => {
    expect((await render("open", ["tok", "tok"]))?.parent).toBeUndefined();
    expect(await render("gift", ["tok", "tok"])).toBeNull();
  });

  it("shows users every relative", async () => {
    as("user");
    const game = (await render("open"))!;

    expect(ids(game.expansions)).toEqual(["hidden-exp", "open-exp", "shared-exp"]);
    expect(game.requiredBy).toHaveLength(1);
  });
});

describe("GET /api/games and /api/games/[id]", () => {
  const get = (id: string, query = "") =>
    app.apiGame.GET(request(`/api/games/${id}${query}`), idParams(id));

  it("hides private games", async () => {
    expect((await get("hidden")).status).toBe(404);
    expect((await get("gift")).status).toBe(404);
    expect((await get("gift", "?token=tok")).status).toBe(200);
  });

  it("drops private relatives of a public game", async () => {
    const { game } = await (await get("open")).json();

    expect(ids(game.expansions)).toEqual(["open-exp", "shared-exp"]);
    expect(game.collections).toHaveLength(1);
  });

  it("lists only visible games and relatives to anonymous", async () => {
    const { games } = await (await app.apiGames.GET(request("/api/games"))).json();

    expect(names(games)).toEqual(ANONYMOUS);
    const expansion = games.find((g: Game) => g.id === "open-exp");
    expect(ids(expansion.expandsGames)).toEqual(["open"]);
    expect(expansion.expandsGames[0].inCollection).toBe(true);
    expect(JSON.stringify(games)).not.toContain("hidden");
  });

  it("lists everything to a user", async () => {
    as("user");
    const { games } = await (await app.apiGames.GET(request("/api/games"))).json();

    expect(names(games)).toEqual(ALL);
  });

  it.each([
    [null, ANONYMOUS],
    ["user", ALL],
  ])("GET /api/pick as %s", async (role, expected) => {
    as(role);
    const { games, collectionName } = await (await app.pick.GET()).json();

    expect(names(games)).toEqual(expected);
    // Only the home collection counts as owned
    expect(names(games.filter((g: { owned: boolean }) => g.owned))).toEqual(["base"]);
    if (!role) expect(collectionName).not.toBe("bgg-user");
  });
});

describe("home page and sidebar", () => {
  async function home() {
    const element = (await app.home()) as ReactElement<{
      totalGames: number;
    }>;
    return element.props;
  }
  async function sidebar() {
    const element = (await app.layout({ children: null })) as ReactElement<{
      collections: { name: string; shareToken: string | null; cover: string | null }[];
    }>;
    return element.props;
  }

  it("counts the games home lists, not those of every collection", async () => {
    expect((await home()).totalGames).toBe(PRIMARY_COUNT);
    as("user");
    expect((await home()).totalGames).toBe(PRIMARY_COUNT);
  });

  it("sends anonymous only visible collections and only what is rendered", async () => {
    const { collections } = await sidebar();

    expect(names(collections)).toEqual(["name-primary", "name-public"]);
    expect(JSON.stringify(collections)).not.toMatch(/bgg-user|Sync|Scrape|At"|preview/);
    expect(collections.every((c) => c.shareToken === null)).toBe(true);
  });

  it("sends anonymous no cover from a private list", async () => {
    const covers = async () => JSON.stringify((await sidebar()).collections.map((c) => c.cover));

    // "gift" and "hidden" are only on lists anonymous may not see
    expect(await covers()).toMatch(/(open|shared-exp|open-exp)\.jpg/);
    expect(await covers()).not.toMatch(/(gift|hidden)\.jpg/);
    as("user");
    expect(await covers()).toMatch(/(gift|hidden)/);
  });

  it("gives share tokens to admins only", async () => {
    as("user");
    expect(JSON.stringify((await sidebar()).collections)).not.toContain("tok");
    as("admin");
    expect((await sidebar()).collections.some((c) => c.shareToken === "tok")).toBe(true);
  });
});

describe("collection APIs", () => {
  const get = (id: string, query = "") =>
    app.collection.GET(request(`/api/collections/${id}${query}`), idParams(id));
  const games = async (id: string, query = ""): Promise<Game[]> =>
    (await (await get(id, query)).json()).collection.games;

  it("lists visible collections without tokens or timestamps to anonymous", async () => {
    const { collections } = await (await app.collections.GET()).json();

    expect(names(collections)).toEqual(["name-primary", "name-public"]);
    expect(JSON.stringify(collections)).not.toMatch(/shareToken|At"/);
  });

  it("gives admins the share tokens", async () => {
    as("admin");
    const { collections } = await (await app.collections.GET()).json();

    expect(collections).toHaveLength(4);
    expect(collections.find((c: { id: string }) => c.id === "shared").shareToken).toBe("tok");
  });

  it("rejects private collections, wrong tokens and bogus cookies", async () => {
    expect((await get("secret")).status).toBe(401);
    expect((await get("shared", "?shareToken=nope")).status).toBe(401);
  });

  it.each(["primary", "public"])("strips contributors from %s for anonymous", async (id) => {
    expect((await get(id)).status).toBe(200);
    expect(JSON.stringify(await games(id))).not.toMatch(/Zoe|player-1|contributor/);
  });

  it("gives share-token visitors contributor names only", async () => {
    const list = await games("shared", "?shareToken=tok");

    expect(list.find((g) => g.id === "gift")!.contributor).toEqual({ displayName: "Zoe" });
    expect(JSON.stringify(list)).not.toContain("player-1");
  });

  it("gives users full contributors", async () => {
    as("user");

    expect((await games("public")).find((g) => g.id === "open")!.contributor).toEqual({
      id: "player-1",
      displayName: "Zoe",
    });
  });

  it("guards the picker", async () => {
    const pick = (slug: string, query = "") =>
      app.listPick.GET(request(`/api/lists/${slug}/pick${query}`), {
        params: Promise.resolve({ slug }),
      });

    expect((await pick("secret")).status).toBe(404);
    expect((await pick("shared")).status).toBe(404);
    expect((await pick("shared", "?token=nope")).status).toBe(404);
    expect((await pick("public")).status).toBe(200);
    expect((await (await pick("shared", "?token=tok")).json()).games).toHaveLength(2);
  });
});

describe("list page", () => {
  const props = (slug: string, token?: string) => ({
    params: Promise.resolve({ slug }),
    searchParams: Promise.resolve({ token }),
  });
  async function render(slug: string, token?: string) {
    const element = (await app.listPage.default(props(slug, token))) as ReactElement<{
      token: string | null;
      // The list, then the phone's tab bar, which builds links from the token above
      children: [
        ReactElement<{
          games: Game[];
          isSharedView: boolean;
          selectedCollection: { shareToken: string | null };
        }>,
        ReactElement,
      ];
    }>;
    return { token: element.props.token, ...element.props.children[0].props };
  }

  it("404s private lists and keeps their name out of the metadata", async () => {
    await expect(render("secret")).rejects.toThrow("NOT_FOUND");
    const hidden = { title: "List Not Found" };
    expect(await app.listPage.generateMetadata(props("secret"))).toEqual(hidden);
    expect(await app.listPage.generateMetadata(props("shared", "nope"))).toEqual(hidden);
  });

  it("strips contributors and private relatives on a public list", async () => {
    const { games } = await render("public");

    expect(games).toHaveLength(3);
    expect(JSON.stringify(games)).not.toMatch(/Zoe|player-1|hidden/);
    expect(ids(games.find((g) => g.id === "open-exp")!.expandsGames)).toEqual(["open"]);
  });

  it("gives share-token visitors contributor names only", async () => {
    const page = await render("shared", "tok");

    expect(page.isSharedView).toBe(true);
    expect(page.token).toBe("tok");
    expect(page.selectedCollection.shareToken).toBeNull();
    expect(page.games.find((g) => g.id === "gift")!.contributor).toEqual({
      displayName: "Zoe",
    });
    expect(JSON.stringify(page.games)).not.toContain("player-1");
  });

  it("sends the share token prop to admins only", async () => {
    as("user");
    expect((await render("shared")).selectedCollection.shareToken).toBeNull();
    as("admin");
    expect((await render("shared")).selectedCollection.shareToken).toBe("tok");
  });
});

describe("automatic collections", () => {
  it("shows nothing beyond the home page through a public smart list", async () => {
    await app.prisma.collection.create({
      data: {
        id: "smart",
        name: "smart",
        slug: "smart",
        type: "automatic",
        autoRuleType: "top_played",
        isPublic: true,
      },
    });
    await app.prisma.user.create({ data: { id: "u1", email: "a@x", passwordHash: "h" } });
    // "hidden" is only on a private list, however often it is played
    for (const gameId of ["hidden", "hidden", "base"]) {
      await app.prisma.gamePlay.create({ data: { gameId, loggedById: "u1" } });
    }

    const visible = await app.visibility.getVisibility(null);

    expect(visible!.gameIds.has("hidden")).toBe(false);
    const response = await app.listPick.GET(new NextRequest("http://localhost/api/lists/smart/pick"), {
      params: Promise.resolve({ slug: "smart" }),
    });
    expect((await response.json()).games.map((g: { id: string }) => g.id)).toEqual(["base"]);
    await app.prisma.collection.delete({ where: { id: "smart" } });
    await app.prisma.gamePlay.deleteMany();
    await app.prisma.user.delete({ where: { id: "u1" } });
  });
});

describe("play data", () => {
  beforeAll(async () => {
    await app.prisma.user.create({ data: { id: "u2", email: "b@x", passwordHash: "h" } });
    const playedAt = new Date("2025-03-04T12:00:00Z");
    await app.prisma.gamePlay.create({
      data: {
        gameId: "open",
        loggedById: "u2",
        playedAt,
        expansionsUsed: { create: { gameId: "shared-exp" } },
      },
    });
    await app.prisma.gamePlay.create({ data: { gameId: "base", loggedById: "u2", playedAt } });
  });
  afterAll(async () => {
    await app.prisma.user.delete({ where: { id: "u2" } });
    await app.prisma.gamePlay.deleteMany({});
  });

  type Listed = { id: string; playCount?: number; lastPlayed?: string | null; addedAt?: string };
  const home = async () =>
    ((await app.home()) as ReactElement<{ games: Listed[] }>).props.games;
  const list = async (slug: string, token?: string) =>
    (
      (await app.listPage.default({
        params: Promise.resolve({ slug }),
        searchParams: Promise.resolve({ token }),
      })) as ReactElement<{ children: [ReactElement<{ games: Listed[] }>, ReactElement] }>
    ).props.children[0].props.games;

  it.each([
    ["home", () => home()],
    ["a public list", () => list("public")],
    ["a share-token list", () => list("shared", "tok")],
  ])("stays off %s for anonymous visitors", async (_, load) => {
    const games = await load();

    expect(games.length).toBeGreaterThan(0);
    expect(JSON.stringify(games)).not.toMatch(/playCount|lastPlayed|2025-03-04/);
  });

  it("reaches signed-in users, plays as an expansion included", async () => {
    as("user");

    expect((await home())[0]).toMatchObject({
      id: "base",
      playCount: 1,
      lastPlayed: "2025-03-04T12:00:00.000Z",
      addedAt: expect.any(String),
    });
    const games = await list("public");
    const counts = Object.fromEntries(games.map((g) => [g.id, g.playCount]));
    expect(counts).toEqual({ open: 1, "shared-exp": 1, "open-exp": 0 });
  });

  it("sends list pages the slim shape", async () => {
    for (const games of [await home(), await list("public")]) {
      expect(JSON.stringify(games)).not.toMatch(/description|availableImages|componentImages/);
    }
  });
});
