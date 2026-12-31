// @vitest-environment node
// Real database: what counts as new, first or together is what is under test.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

const NOW = new Date("2026-12-31T12:00:00Z");

describe("lib/year-review against a real database", () => {
  let db: TestDb;
  let lib: typeof import("./year-review");
  let homeId: string;

  beforeEach(async () => {
    vi.resetModules();
    delete (globalThis as { prisma?: unknown }).prisma;
    db = await createTestDb();
    lib = await import("./year-review");
    const home = await db.prisma.collection.findFirstOrThrow({ where: { isPrimary: true } });
    homeId = home.id;
    // All that the migrations made, the smart list too
    await db.prisma.collection.updateMany({ data: { createdAt: new Date("2025-01-01T00:00:00Z") } });
    for (const id of ["azul", "catan", "pandemic"]) await db.prisma.game.create({ data: { id, name: id } });
    for (const id of ["ana", "bo", "cy"]) await db.prisma.player.create({ data: { id, displayName: id } });
  });

  afterEach(() => db.cleanup());

  let n = 0;
  const play = (day: string, gameId = "azul", players: string[] = [], more: object = {}) =>
    db.prisma.gamePlay.create({
      data: {
        id: `p${String(++n).padStart(4, "0")}`,
        gameId,
        playedAt: new Date(`${day}T12:00:00Z`),
        players: { create: players.map((p) => (p.startsWith("guest:") ? { name: p.slice(6) } : { name: p, playerId: p })) },
        ...more,
      },
    });
  const own = (gameId: string, data: object) =>
    db.prisma.collectionGame.create({ data: { collectionId: homeId, gameId, ...data } });
  const review = async (year = 2026) => (await lib.getYearReview(year, NOW)).review!;

  it("has nothing without plays", async () => {
    expect(await lib.getYearReview(2026, NOW)).toEqual({ years: [], review: null });
  });

  it("opens the running year in December", async () => {
    await play("2025-05-01");
    await play("2026-05-01");

    const november = await lib.getYearReview(2026, new Date("2026-11-30T23:59:59Z"));
    expect(november.years).toEqual([2025]);
    expect(november.review?.year).toBe(2025);
    expect((await lib.getYearReview(undefined, new Date("2026-12-01T00:00:00Z"))).review?.year).toBe(2026);
  });

  it("keeps a year with one play short", async () => {
    await play("2026-03-01", "azul", ["ana"]);

    expect(await review()).toMatchObject({
      plays: 1, days: 1, more: null, months: [], biggestDay: null, streak: null, back: null,
      wonTogether: null, newGames: [], newLists: [], order: ["azul"],
      people: { count: 1, together: null, newcomers: [], top: [{ name: "ana", count: 1, times: null }] },
    });
  });

  it("ranks games by plays and keeps the order they were first played in", async () => {
    await play("2026-01-05", "catan");
    await play("2026-01-06", "azul");
    await play("2026-02-06", "azul");

    const result = await review();
    expect(result.games.map((g) => [g.id, g.count])).toEqual([["azul", 2], ["catan", 1]]);
    expect(result.order).toEqual(["catan", "azul"]);
  });

  it("knows where the year was played, however it was written", async () => {
    await play("2026-01-05", "catan", [], { location: "Home" });
    await play("2026-01-06", "azul", [], { location: "home " });
    await play("2026-01-07", "azul", [], { location: "Cabin" });
    await play("2026-03-07", "azul");

    const result = await review();
    expect(result.places).toEqual({
      count: 2,
      top: [{ name: "Home", count: 2, gameIds: ["catan", "azul"] }, { name: "Cabin", count: 1, gameIds: ["azul"] }],
    });
    expect(result.firstDays).toEqual(["2026-01-05", "2026-01-06"]);
    expect(result.monthPlays.slice(0, 4)).toEqual([3, 0, 1, 0]);
  });

  it("compares with the year before only when that one says something, and only upwards", async () => {
    for (let i = 0; i < 9; i++) await play("2025-05-01");
    for (let i = 0; i < 12; i++) await play("2026-05-01");
    expect((await review()).more).toBeNull();

    await play("2025-06-01");
    expect((await review()).more).toBe(2);
    for (let i = 0; i < 5; i++) await play("2025-06-01");
    expect((await review()).more).toBeNull();
  });

  it("finds the biggest day, an imported entry counted once", async () => {
    for (const id of ["7", "7-2", "7-3"]) await play("2026-01-01", "azul", [], { bggPlayId: id });
    await play("2026-02-02", "azul", ["ana"]);
    await play("2026-02-02", "catan", ["bo", "ana"]);

    expect((await review()).biggestDay).toEqual({
      day: "2026-02-02", plays: 2, gameIds: ["azul", "catan"], people: ["ana", "bo"], colors: [0, 1],
    });
  });

  it("counts weeks from Monday to Sunday", async () => {
    await play("2026-01-04"); // Sunday
    await play("2026-01-05"); // Monday, the next week
    await play("2026-01-11"); // Sunday of the same week
    await play("2026-01-12");
    await play("2026-02-10");

    expect((await review()).streak).toEqual({ weeks: 3, from: "2026-01-04", to: "2026-01-12" });
  });

  it("finds the game that was away longest", async () => {
    await play("2019-01-01", "catan");
    await play("2023-01-01", "azul");
    await play("2025-12-01", "pandemic");
    for (const id of ["azul", "catan", "pandemic"]) await play("2026-01-05", id);

    expect((await review()).back).toMatchObject({ game: { id: "catan" }, since: 2019 });
  });

  it("names a favourite and a pair only without a tie", async () => {
    await play("2026-01-01", "azul", ["ana", "bo", "cy"]);
    await play("2026-01-02", "azul", ["ana", "bo"]);
    await play("2026-01-03", "catan", ["ana", "bo"]);
    await play("2026-01-04", "catan", ["bo"]);

    const { people } = await review();
    expect(people.together).toMatchObject({ names: ["ana", "bo"], count: 3, games: [{ id: "azul", count: 2 }, { id: "catan", count: 1 }] });
    expect(people.top.map((p) => [p.name, p.count, p.times, p.games])).toEqual([["bo", 4, null, 2], ["ana", 3, 2, 2], ["cy", 1, null, 1]]);

    for (const day of ["05", "06"]) await play(`2026-01-${day}`, "azul", ["cy", "bo"]);
    expect((await review()).people.together).toBeNull();
  });

  it("names newcomers only with a history, and not who was a guest before", async () => {
    await play("2026-01-01", "azul", ["ana", "bo", "cy"]);
    for (let i = 0; i < 9; i++) await play("2025-01-01", "azul", ["ana", "guest: CY "]);
    expect((await review()).people.newcomers).toEqual([]);

    await play("2025-01-01", "azul", ["ana"]);
    expect((await review()).people.newcomers).toEqual(["bo"]);
  });

  it("counts co-op plays won together", async () => {
    for (const outcome of ["coop_won", "coop_lost"]) await play("2026-01-01", "pandemic", ["ana"], { outcome });
    expect((await review()).wonTogether).toBeNull();
    await play("2026-01-01", "pandemic", ["ana"], { outcome: "coop_won" });
    expect((await review()).wonTogether).toEqual({ won: 2, plays: 3 });
  });

  it("takes a game as new by its date, else by the day it was added", async () => {
    const add = async (id: string, data: object, game: object = {}) => {
      await db.prisma.game.create({ data: { id, name: id, ...game } });
      await own(id, data);
    };
    const may = new Date("2026-05-05T00:00:00Z");
    await add("dated", { acquisitionDate: new Date("2026-01-01T00:00:00Z"), addedAt: new Date("2025-01-01") });
    await add("added", { addedAt: may });
    await add("older", { acquisitionDate: new Date("2020-01-01T00:00:00Z"), addedAt: may });
    await add("sold", { addedAt: may, removedAt: may });
    await add("borrowed", { addedAt: may, contributorId: "ana" });
    await add("expansion", { addedAt: may }, { isExpansion: true });
    for (let i = 0; i < 10; i++) await add(`bulk${i}`, { addedAt: new Date("2026-06-06T10:00:00Z") });
    await play("2026-07-01", "added");

    expect((await review()).newGames.map((g) => [g.id, g.count])).toEqual([["added", 1], ["dated", 0]]);
  });

  it("leaves out what was added while the collection was set up", async () => {
    await db.prisma.collection.update({ where: { id: homeId }, data: { createdAt: new Date("2026-03-01T00:00:00Z") } });
    await own("azul", { addedAt: new Date("2026-03-02T00:00:00Z") });
    await own("catan", { addedAt: new Date("2026-03-04T00:00:00Z") });
    await play("2026-07-01");

    expect((await review()).newGames.map((g) => g.id)).toEqual(["catan"]);
  });

  it("lists the year's lists, never a wishlist", async () => {
    await db.prisma.collection.createMany({
      data: [
        { name: "Trip", slug: "trip", createdAt: new Date("2026-02-01") },
        { name: "Old", slug: "old", createdAt: new Date("2025-12-31T23:59:59Z") },
        { name: "Gift ideas", slug: "gifts", isWishlist: true, createdAt: new Date("2026-02-01") },
      ],
    });
    await play("2026-07-01");

    expect((await review()).newLists).toEqual([{ name: "Trip", href: "/lists/trip" }]);

    await play("2025-07-01");
    expect((await review(2025)).newLists.map((l) => l.name)).toEqual(["Old"]);
  });
});
