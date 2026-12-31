// @vitest-environment node
// Real database: the first play of a game, and the one with its best score
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

describe("milestones", () => {
  let db: TestDb;
  let plays: typeof import("./plays");

  beforeAll(async () => {
    db = await createTestDb();
    plays = await import("./plays");
    await db.prisma.game.createMany({ data: [{ id: "1", name: "Azul" }, { id: "2", name: "Golf" }] });
  });
  afterAll(() => db.cleanup());
  beforeEach(() => db.prisma.gamePlay.deleteMany());

  /** The first score is the winner's */
  const play = (day: number, scores: (number | null)[], { gameId = "1", outcome = null as string | null } = {}) =>
    db.prisma.gamePlay.create({
      data: {
        gameId,
        outcome,
        playedAt: new Date(Date.UTC(2026, 0, day)),
        players: { create: scores.map((score, i) => ({ name: `P${i}`, score, isWinner: i === 0 })) },
      },
    });
  /** By day of January */
  const milestones = async (filters = {}) => {
    const { items } = await plays.getGamePlaysPage({ limit: 50, ...filters });
    return Object.fromEntries(
      items.filter((p) => p.milestones).map((p) => [new Date(p.playedAt).getUTCDate(), p.milestones])
    );
  };

  it("marks the first play and the best score, which a tie does not take over", async () => {
    await play(1, [50, 40]);
    await play(2, [90, 30]);
    await play(3, [90, 20]);
    expect(await milestones()).toEqual({ 1: ["first"], 2: ["best"] });
  });

  it("takes the lowest score where the lowest wins", async () => {
    await play(1, [70, 80], { gameId: "2" });
    await play(2, [65, 99], { gameId: "2" });
    expect(await milestones()).toEqual({ 1: ["first"], 2: ["best"] });
  });

  it("names no best score for one scored play, or when who wins is unclear", async () => {
    await play(1, [50, 40]);
    await play(2, [null, null]);
    expect(await milestones()).toEqual({ 1: ["first"] });
    await play(3, [10, 40]); // as often the lowest as the highest
    expect(await milestones()).toEqual({ 1: ["first"] });
  });

  it("leaves out co-op and team scores", async () => {
    await play(1, [50, 40]);
    await play(2, [60, 40]);
    await play(3, [900, 900], { outcome: "coop_won" });
    await play(4, [900, 1], { outcome: "team" });
    expect(await milestones()).toEqual({ 1: ["first"], 2: ["best"] });
  });

  it("looks at all plays, not only the page", async () => {
    await play(1, [90, 40]);
    await play(2, [60, 40]);
    expect(await milestones({ limit: 1 })).toEqual({});
  });
});
