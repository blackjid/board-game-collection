// @vitest-environment node
// Importing plays from BoardGameGeek, against a real database
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { BggPlaysPreview } from "@/lib/bgg-plays";
import type { BggPlay } from "@/lib/bgg/types";
import { BggError } from "@/lib/bgg/errors";
import { createTestDb } from "@/test/db";

vi.unmock("@/lib/prisma");
const { getPlays, enqueueScrapeMany } = vi.hoisted(() => ({ getPlays: vi.fn(), enqueueScrapeMany: vi.fn() }));
vi.mock("@/lib/bgg", () => ({ getBggClient: () => ({ getPlays }) }));
vi.mock("@/lib/scrape-queue", () => ({ enqueueScrapeMany }));
vi.mock("@/lib/auth", () => ({
  requireAdmin: vi.fn(async () => ({ id: "admin", role: "admin" })),
  getCurrentUser: vi.fn(async () => ({ id: "admin", role: "admin" })),
}));

let db: Awaited<ReturnType<typeof createTestDb>>;
let prisma: (typeof import("@/lib/prisma"))["default"];
let importRoute: typeof import("./route");
let previewRoute: typeof import("./preview/route");

const entry = (id: string, more: Partial<BggPlay> = {}): BggPlay => ({
  id, date: "2023-02-15", quantity: 1, minutes: 60, incomplete: false, location: null, comments: null,
  game: { id: "11", name: "Bohnanza", isExpansion: false }, players: [], ...more,
});
const ann = { name: "Ann", score: 12, isWinner: true };
const mp = { name: "MP", score: null, isWinner: false };

const send = async (route: { POST: typeof importRoute.POST }, body: object) => {
  const response = await route.POST(
    new NextRequest("http://localhost/api/plays/import", { method: "POST", body: JSON.stringify(body) })
  );
  return { status: response.status, ...(await response.json()) };
};
const preview = (): Promise<BggPlaysPreview & { status: number }> => send(previewRoute, { username: "me" });
const save = (ids: string[], people: Record<string, string> = {}) => send(importRoute, { username: "me", ids, people });
const log = (...plays: BggPlay[]) => getPlays.mockResolvedValue({ plays, complete: true });

beforeAll(async () => {
  db = await createTestDb();
  prisma = (await import("@/lib/prisma")).default;
  importRoute = await import("./route");
  previewRoute = await import("./preview/route");
});
afterAll(() => db.cleanup());

beforeEach(async () => {
  vi.clearAllMocks();
  enqueueScrapeMany.mockResolvedValue([]);
  await prisma.gamePlay.deleteMany();
  await prisma.player.deleteMany();
  await prisma.savedLocation.deleteMany();
  await prisma.collection.deleteMany();
  await prisma.game.deleteMany();
  await prisma.user.deleteMany();
  await prisma.user.create({ data: { id: "admin", email: "a@example.test", passwordHash: "x", role: "admin" } });
  await prisma.game.create({ data: { id: "11", name: "Bohnanza" } });
  await prisma.collection.create({ data: { name: "Mine", isPrimary: true } });
  await prisma.player.createMany({
    data: [
      { id: "ann", displayName: "ann" },
      { id: "maria", displayName: "María" },
      { id: "pili1", displayName: "Pili" },
      { id: "pili2", displayName: "Pili" },
    ],
  });
});

describe("previewing", () => {
  it("lists what is new, marks what may be here, and suggests only sure people", async () => {
    await prisma.gamePlay.create({ data: { gameId: "11", playedAt: new Date("2023-02-14T15:00:00Z") } });
    log(
      entry("1", { players: [ann, mp, { ...mp, name: "Pili" }] }),
      entry("2", { date: "2023-02-14", quantity: 5 }),
      entry("3", { date: null })
    );

    const found = await preview();

    expect(found.plays.map(({ id, count, maybeHere }) => [id, count, maybeHere])).toEqual([
      ["1", 1, false],
      ["2", 5, true],
    ]);
    expect(found.undated).toBe(1);
    expect(found.people).toEqual([
      { name: "Ann", player: { id: "ann", displayName: "ann" } },
      { name: "MP", player: null },
      // Two people are called so
      { name: "Pili", player: null },
    ]);
    expect(await prisma.gamePlay.count()).toBe(1);
    expect((await prisma.collection.findFirstOrThrow()).bggUsername).toBe("me");
  });

  it("says when BoardGameGeek does not know the name", async () => {
    getPlays.mockRejectedValue(new BggError("BGG_INVALID_USER", "BoardGameGeek does not know that username"));
    expect(await preview()).toMatchObject({ code: "BGG_INVALID_USER" });
  });
});

describe("importing", () => {
  it("saves the chosen plays with their people, place and day", async () => {
    await prisma.savedLocation.create({ data: { id: "home", name: "Home", latitude: 1, longitude: 2 } });
    log(entry("1", { players: [ann, mp], location: "home", comments: "Fun" }), entry("2"));

    expect(await save(["1"], { Ann: "ann" })).toMatchObject({ status: 200, plays: 1, games: 0 });

    const [play, ...others] = await prisma.gamePlay.findMany({ include: { players: { orderBy: { name: "asc" } } } });
    expect(others).toEqual([]);
    expect(play).toMatchObject({
      bggPlayId: "1", loggedById: "admin", duration: 60, notes: "Fun", location: "Home", savedLocationId: "home",
      playedAt: new Date("2023-02-15T12:00:00Z"),
      players: [
        { name: "Ann", playerId: "ann", isWinner: true, score: 12 },
        { name: "MP", playerId: null, isWinner: false, score: null },
      ],
    });
  });

  it("makes several plays of one entry, and never imports it twice", async () => {
    log(entry("1", { quantity: 3 }));
    expect(await save(["1"])).toMatchObject({ plays: 3 });
    expect(await save(["1"])).toMatchObject({ plays: 0 });
    const plays = await prisma.gamePlay.findMany({ orderBy: { bggPlayId: "asc" } });
    // An hour in all, not an hour each
    expect(plays.map((play) => [play.bggPlayId, play.duration])).toEqual([["1", null], ["1-2", null], ["1-3", null]]);
    expect(await preview()).toMatchObject({ plays: [], here: 1 });
  });

  it("remembers who a name was", async () => {
    log(entry("1", { players: [mp] }), entry("2", { players: [mp] }));
    await save(["1"], { MP: "maria" });
    expect((await preview()).people).toEqual([{ name: "MP", player: { id: "maria", displayName: "María" } }]);
  });

  it("adds an unknown game without owning it", async () => {
    log(entry("1", { game: { id: "99", name: "Puerto Rico", isExpansion: false } }));
    expect(await save(["1"])).toMatchObject({ plays: 1, games: 1 });
    expect(await prisma.game.findUnique({ where: { id: "99" }, include: { collections: true } })).toMatchObject({
      name: "Puerto Rico",
      collections: [],
    });
    expect(enqueueScrapeMany).toHaveBeenCalledWith([expect.objectContaining({ id: "99" })]);
  });

  it("saves nothing when two names of one play are the same person, or a player is gone", async () => {
    log(entry("1"), entry("2", { players: [ann, mp] }));
    const answer = await save(["1", "2"], { Ann: "ann", MP: "ann" });
    expect(answer.status).toBe(400);
    expect(answer.error).toContain("cannot be the same person");
    expect((await save(["1", "2"], { MP: "gone" })).status).toBe(409);
    expect(await prisma.gamePlay.count()).toBe(0);
  });
});
