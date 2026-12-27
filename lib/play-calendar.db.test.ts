// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

describe("the plays summary against a real database", () => {
  let db: TestDb;
  let calendar: typeof import("./play-calendar");
  let plays: typeof import("./plays");

  beforeAll(async () => {
    db = await createTestDb();
    calendar = await import("./play-calendar");
    plays = await import("./plays");

    await db.prisma.game.createMany({
      data: [
        { id: "azul", name: "Azul" },
        { id: "root", name: "Root" },
        { id: "shelf", name: "Never played" },
      ],
    });
    await db.prisma.player.createMany({
      data: [
        { id: "ann", displayName: "Ann", createdAt: new Date("2020-01-01") },
        { id: "bo", displayName: "Bo", createdAt: new Date("2021-01-01") },
      ],
    });
    const play = (
      id: string,
      gameId: string,
      playedAt: string,
      winners: string[],
      outcome: string | null = null
    ) =>
      db.prisma.gamePlay.create({
        data: {
          id,
          gameId,
          playedAt: new Date(playedAt),
          outcome,
          players: {
            create: ["ann", "bo"].map((playerId) => ({
              playerId,
              name: playerId,
              isWinner: winners.includes(playerId),
            })),
          },
        },
      });
    // Late on the 31st in UTC, whatever the server's time zone
    await play("p1", "azul", "2026-10-31T23:30:00Z", ["ann"]);
    await play("p2", "azul", "2026-11-01T12:00:00Z", ["bo"]);
    await play("p3", "root", "2026-11-01T12:00:00Z", ["ann", "bo"], "coop_won");
    await play("p4", "root", "2026-11-01T18:00:00Z", []);
  });

  afterAll(async () => {
    await db.cleanup();
  });

  it("counts all plays by their UTC day, with the latest play's game", async () => {
    const { days } = await calendar.getPlaySummary();

    expect(Object.keys(days).sort()).toEqual(["2026-10-31", "2026-11-01"]);
    expect(days["2026-10-31"]).toMatchObject({ count: 1, game: { name: "Azul" } });
    expect(days["2026-11-01"]).toMatchObject({ count: 3, game: { name: "Root" } });
  });

  it("counts a co-op in own wins but not for the month's leader", async () => {
    const { winners, leaders } = await calendar.getPlaySummary();

    expect(winners.map((w) => [w.name, w.wins, w.color])).toEqual([
      ["Ann", 2, 0],
      ["Bo", 2, 1],
    ]);
    expect(leaders).toEqual({
      "2026-10": { name: "Ann", wins: 1 },
      "2026-11": { name: "Bo", wins: 1 },
    });
  });

  it("applies the filters to the summary and the pages alike", async () => {
    const { days } = await calendar.getPlaySummary({ gameId: "root", playerId: "bo" });
    const page = await plays.getGamePlaysPage({ gameId: "root", playerId: "bo", limit: 1 });

    expect(Object.keys(days)).toEqual(["2026-11-01"]);
    expect(days["2026-11-01"].count).toBe(2);
    expect(page.total).toBe(2);
    expect((await plays.getGamePlaysPage({ playerId: "nobody", limit: 10 })).total).toBe(0);
  });

  it("offers only games and players that have plays", async () => {
    const { games, players } = await calendar.getPlayFilterOptions();

    expect(games.map((g) => g.name)).toEqual(["Azul", "Root"]);
    expect(players.map((p) => p.name)).toEqual(["Ann", "Bo"]);
  });
});
