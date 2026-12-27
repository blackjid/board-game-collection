// @vitest-environment node
// Real database: grouping, relation filters and dates are what is under test.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

describe("lib/stats against a real database", () => {
  let db: TestDb;
  let stats: typeof import("./stats");
  let plays: typeof import("./plays");

  beforeAll(async () => {
    db = await createTestDb();
    stats = await import("./stats");
    plays = await import("./plays");
  });

  afterAll(() => db.cleanup());

  it("should be empty without data", async () => {
    const result = await stats.getStats(2026);

    expect(result).toMatchObject({
      hIndex: 0,
      years: [],
      neverPlayed: [],
      recap: null,
    });
    expect(await stats.getGameStats("nope")).toMatchObject({ plays: 0, lastPlayed: null });
    expect(await stats.getPlayerStats("nope")).toBeNull();
  });

  describe("with plays", () => {
    beforeAll(async () => {
      const { prisma } = db;
      // The migrations create the primary collection
      const home = await prisma.collection.findFirstOrThrow({ where: { isPrimary: true } });
      for (const [id, isExpansion, scraped, owned] of [
        ["azul", false, true, true],
        ["catan", false, true, true],
        ["unplayed", false, true, true],
        ["expansion", true, true, true],
        ["unscraped", false, false, true],
        ["elsewhere", false, true, false],
      ] as const) {
        await prisma.game.create({
          data: { id, name: id, isExpansion, lastScraped: scraped ? new Date() : null },
        });
        if (owned) await prisma.collectionGame.create({ data: { collectionId: home.id, gameId: id, addedBy: "sync" } });
      }

      // Two different people called Ana
      await prisma.player.create({
        data: { id: "a1", displayName: "Ana", firstName: "Ana", lastName: "Rojas" },
      });
      await prisma.player.create({
        data: { id: "a2", displayName: "Ana", firstName: "Ana", lastName: "Soto" },
      });
      await prisma.player.create({ data: { id: "bo", displayName: "Bo" } });
      await prisma.player.create({ data: { id: "idle", displayName: "Idle" } });

      const row = (playerId: string | null, isWinner = false, name = "Ana") => ({
        playerId,
        name,
        isWinner,
      });
      const play = (
        id: string,
        gameId: string,
        date: string,
        players: ReturnType<typeof row>[],
        location?: string
      ) =>
        prisma.gamePlay.create({
          data: { id, gameId, playedAt: new Date(date), location, players: { create: players } },
        });

      // Last instant of 2025, first of 2026 (UTC)
      await play("p0", "azul", "2025-12-31T23:59:59.999Z", [row("a1", true), row("bo")], "Home");
      await play("p1", "azul", "2026-01-01T00:00:00.000Z", [row("a1"), row("a2")], "home ");
      // Old data: the same player on two rows, one of them the winner
      await play("p2", "azul", "2026-01-31T12:00:00Z", [row("a1"), row("a1", true), row("bo", true)]);
      // A guest who shares the name wins
      await play("p3", "catan", "2026-02-01T12:00:00Z", [row(null, true), row("bo", false, "Bo")]);
      await play("p4", "catan", "2026-02-01T15:00:00Z", [row("a2", true)]);
    });

    it("should count each play once and group by day, month and year in UTC", async () => {
      const result = await stats.getStats();

      expect((await stats.getStats("all")).recap).toMatchObject({ year: "all", plays: 5 });
      expect(result.years).toEqual([2026, 2025]);
      expect(result.recap).toMatchObject({ year: 2026, plays: 4, days: 3, games: 2, newGames: 1 });
      expect(result.recap!.timeline.slice(0, 3)).toEqual([2, 2, 0]);
      expect((await stats.getStats(2025)).recap!.timeline[11]).toBe(1);
      expect((await stats.getStats(1999)).recap!.year).toBe(2026);
    });

    it("should keep namesakes apart and leave guests out of the ranking", async () => {
      const { recap } = await stats.getStats("all");

      expect(recap!.players).toEqual([
        { id: "a1", name: "Ana Rojas", plays: 3, decided: 2, wins: 2 },
        { id: "bo", name: "Bo", plays: 3, decided: 3, wins: 1 },
        { id: "a2", name: "Ana Soto", plays: 2, decided: 1, wins: 1 },
      ]);
      expect(recap!.guestPlays).toBe(1);
    });

    it("should rank games and places and find the unplayed base games", async () => {
      const result = await stats.getStats("all");
      const recap = result.recap!;

      expect(recap.mostPlayed.map((g) => [g.id, g.count])).toEqual([
        ["azul", 3],
        ["catan", 2],
      ]);
      expect(result.hIndex).toBe(2);
      expect(recap.locations).toEqual([{ id: "home", name: "home", count: 2 }]);
      expect(recap.noLocation).toBe(3);
      expect(result.neverPlayed.map((g) => g.id)).toEqual(["unplayed", "unscraped"]);
    });

    it("should summarise a player", async () => {
      const result = await stats.getPlayerStats("a1");

      expect(result).toMatchObject({ name: "Ana Rojas", plays: 3, decided: 2, wins: 2 });
      expect(result!.favouriteGames).toEqual([
        { id: "azul", name: "azul", count: 3, wins: 2, image: null },
      ]);
      expect(result!.partners.map((p) => [p.name, p.count])).toEqual([
        ["Bo", 2],
        ["Ana Soto", 1],
      ]);
      expect(result!.recentPlays.map((p) => [p.id, p.won, p.winners])).toEqual([
        ["p2", true, ["Ana Rojas", "Bo"]],
        ["p1", false, []],
        ["p0", true, ["Ana Rojas"]],
      ]);
      expect(await stats.getPlayerStats("idle")).toMatchObject({ plays: 0, lastPlayed: null });
    });

    it("should list a game's winners, guests counted apart", async () => {
      expect(await stats.getGameStats("catan")).toEqual({
        plays: 2,
        lastPlayed: new Date("2026-02-01T15:00:00Z"),
        coopWon: 0,
        coopLost: 0,
        decided: 2,
        winners: [{ id: "a2", name: "Ana Soto", count: 1 }],
        guestWins: 1,
      });
    });

    it("should label namesakes in play lists", async () => {
      const [latest] = await plays.listGamePlays({ gameId: "azul" });

      expect(latest.players.map((p) => p.label)).toEqual(["Ana Rojas", "Ana Rojas", undefined]);
    });
  });

  // Runs after the block above, so its data cannot change those totals
  describe("with ties, guests and namesakes", () => {
    beforeAll(async () => {
      const { prisma } = db;
      for (const [id, name] of [["zeta", "Zeta"], ["mid", "Mid"], ["beta", "Beta"]]) {
        await prisma.game.create({ data: { id, name } });
      }
      for (const [id, displayName, createdAt] of [
        ["yan", "Yan", "2020-01-01"],
        ["cid", "Cid", "2020-01-02"],
        ["dee", "Dee", "2020-01-03"],
      ]) {
        await prisma.player.create({ data: { id, displayName, createdAt: new Date(createdAt) } });
      }
      // Same display and full name; the younger one is inserted first
      for (const [id, createdAt] of [["twin2", "2021-01-02"], ["twin1", "2021-01-01"]]) {
        await prisma.player.create({
          data: { id, displayName: "Sam", firstName: "Sam", lastName: "Paz", createdAt: new Date(createdAt) },
        });
      }
      await prisma.savedLocation.create({
        data: { id: "loc", name: "Cabin", latitude: 0, longitude: 0 },
      });

      const row = (playerId: string | null, isWinner = false) => ({
        playerId,
        name: playerId ?? "Visitor",
        isWinner,
      });
      const play = (
        gameId: string,
        date: string,
        players: ReturnType<typeof row>[],
        extra: { location?: string; savedLocationId?: string } = {}
      ) =>
        prisma.gamePlay.create({
          data: { gameId, playedAt: new Date(date), players: { create: players }, ...extra },
        });

      // 2023: Zeta (newest) and Beta tie, Yan and Cid tie ahead of Dee
      await play("beta", "2023-01-01T12:00:00Z", [row("yan", true), row("cid")]);
      // The winning row of a duplicate comes first
      await play("beta", "2023-01-02T12:00:00Z", [row("cid", true), row("cid")]);
      await play("zeta", "2023-01-03T12:00:00Z", [row("yan"), row("dee")]);
      await play("zeta", "2023-01-04T12:00:00Z", [row(null)]);
      await play("mid", "2023-01-05T12:00:00Z", [row(null)]);
      // 2022: guests only, one wins
      await play("mid", "2022-01-01T12:00:00Z", [row(null, true)]);
      // 2021: a losing guest beside a tracked winner
      await play("mid", "2021-01-01T12:00:00Z", [row("twin1", true), row(null), row("twin2")], {
        location: "old text",
        savedLocationId: "loc",
      });
    });

    const named = (items: { name: string }[]) => items.map((i) => i.name);

    it("should show only the chosen year, and every year with gaps for all of them", async () => {
      const year = (await stats.getStats(2023)).recap!;
      expect(year.mostPlayed.map((g) => g.id)).toEqual(["beta", "zeta", "mid"]);
      expect(year.players.map((p) => p.id)).toEqual(["cid", "yan", "dee"]);

      // 2024 has no play
      const all = (await stats.getStats("all")).recap!;
      expect([all.firstYear, all.timeline]).toEqual([2021, [1, 1, 5, 0, 1, 4]]);
      expect(all.newGames).toBe(all.games);
    });

    it("should keep the H-index over all time when a year is chosen", async () => {
      // 2022 has a single play, so its own H-index would be 1
      const { hIndex } = await stats.getStats("all");
      expect(hIndex).toBeGreaterThan(1);
      expect((await stats.getStats(2022)).hIndex).toBe(hIndex);
    });

    it("should show the chosen cover of a listed game first", async () => {
      await db.prisma.game.update({
        where: { id: "mid" },
        data: { image: "https://x/box.jpg", thumbnail: "https://x/small.jpg", selectedThumbnail: "https://x/mine.jpg" },
      });

      const { recap } = await stats.getStats(2022);
      expect(recap!.mostPlayed.map((g) => g.image)).toEqual(["https://x/mine.jpg"]);
      expect((await stats.getPlayerStats("twin1"))!.recentPlays[0].image).toBe("https://x/mine.jpg");
    });

    it("should list everyone tied at the top of a year, by name", async () => {
      const { recap } = await stats.getStats(2023);

      expect(named(recap!.topGames)).toEqual(["Beta", "Zeta"]);
      expect(named(recap!.mostActive)).toEqual(["Cid", "Yan"]);
      expect(named(recap!.mostWins)).toEqual(["Cid", "Yan"]);
      expect(recap!.mostWins.map((p) => p.wins)).toEqual([1, 1]);
    });

    it("should tell a year only guests won from one without winners", async () => {
      const { recap } = await stats.getStats(2022);

      expect(recap).toMatchObject({ plays: 1, decided: 1, mostActive: [], mostWins: [] });
    });

    it("should not count a guest who lost as a guest win", async () => {
      // Guest plays of Mid: a win in 2022, a loss in 2021 and in 2023
      expect((await stats.getGameStats("mid")).guestWins).toBe(1);
    });

    it("should use a saved location's name and number identical full names", async () => {
      const recap = (await stats.getStats("all")).recap!;

      expect(recap.locations.map((l) => l.name)).toContain("Cabin");
      expect(recap.locations.map((l) => l.name)).not.toContain("old text");
      const labels = recap.players.filter((p) => p.id.startsWith("twin"));
      expect(Object.fromEntries(labels.map((p) => [p.id, p.name]))).toEqual({
        twin1: "Sam Paz (1)",
        twin2: "Sam Paz (2)",
      });
    });
  });

  it("should need h games with h plays each for the h-index", () => {
    expect(stats.hIndex([])).toBe(0);
    expect(stats.hIndex([1, 1, 1])).toBe(1);
    expect(stats.hIndex([9, 3, 3, 1])).toBe(3);
  });

  // Last, so its plays cannot change the totals above
  describe("with co-op and team plays", () => {
    beforeAll(async () => {
      const { prisma } = db;
      await prisma.game.create({ data: { id: "coop", name: "Coop" } });
      for (const id of ["eve", "fay"]) {
        await prisma.player.create({ data: { id, displayName: id } });
      }
      const user = await prisma.user.create({ data: { email: "t@x", passwordHash: "h" } });
      const save = (
        outcome: "coop_won" | "coop_lost" | "team",
        day: number,
        players: Parameters<typeof plays.createGamePlay>[1]["players"]
      ) =>
        plays.createGamePlay(user.id, {
          gameId: "coop",
          playedAt: `2030-01-0${day}T12:00:00Z`,
          outcome,
          players,
        });
      const eve = { name: "eve", playerId: "eve" };
      const fay = { name: "fay", playerId: "fay" };
      await save("coop_won", 1, [eve, fay]);
      await save("coop_won", 2, [eve]);
      await save("coop_lost", 3, [eve, fay]);
      await save("team", 4, [{ ...eve, team: "A" }, { ...fay, team: "B", isWinner: true }]);
    });

    it("should count co-op as a player's results, a loss included", async () => {
      expect(await stats.getPlayerStats("eve")).toMatchObject({ plays: 4, decided: 4, wins: 2 });
      const fay = await stats.getPlayerStats("fay");
      expect(fay).toMatchObject({ plays: 3, decided: 3, wins: 2 });
      expect(fay!.recentPlays.map((p) => p.outcome)).toEqual(["team", "coop_lost", "coop_won"]);
    });

    it("should leave co-op out of rankings between players", async () => {
      expect(await stats.getGameStats("coop")).toMatchObject({
        plays: 4,
        coopWon: 2,
        coopLost: 1,
        decided: 1,
        winners: [{ id: "fay", name: "fay", count: 1 }],
        guestWins: 0,
      });
      const { recap } = await stats.getStats(2030);
      expect(recap).toMatchObject({ decided: 1, mostWins: [{ id: "fay", wins: 1 }] });
      expect(recap!.players.find((p) => p.id === "eve")).toMatchObject({ wins: 2, decided: 4 });
    });
  });

  // Very last: the mistyped year would change every all-time number above
  it("should chart only the latest 20 years, whatever the oldest date", async () => {
    await db.prisma.gamePlay.create({
      data: { gameId: "coop", playedAt: new Date("0026-03-01T12:00:00Z") },
    });

    const { recap } = await stats.getStats("all");

    expect(recap).toMatchObject({ firstYear: 2011, olderYears: true });
    expect(recap!.timeline).toHaveLength(20);
    // The old play still counts everywhere else
    const charted = recap!.timeline.reduce((sum, n) => sum + n, 0);
    expect(recap!.plays).toBe(charted + 1);
  });
});
