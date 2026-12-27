// @vitest-environment node
// Real database: counting and dating each player's plays
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

describe("listPlayers against a real database", () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await createTestDb();
  });

  afterAll(() => db.cleanup());

  it("counts each play once and keeps the latest date", async () => {
    const { listPlayers } = await import("./players");
    await db.prisma.game.create({ data: { id: "1", name: "Azul" } });
    const ann = await db.prisma.player.create({ data: { displayName: "Ann" } });
    await db.prisma.player.create({ data: { displayName: "Bo" } });
    // Old data can hold a player twice in one play
    const row = { name: "Ann", playerId: ann.id };
    for (const [day, players] of [["2026-03-05", [row, row]], ["2026-01-02", [row]]] as const) {
      await db.prisma.gamePlay.create({
        data: { gameId: "1", playedAt: new Date(day), players: { create: [...players] } },
      });
    }

    const [first, second] = await listPlayers();

    expect(first).toMatchObject({ playCount: 2, lastPlayed: new Date("2026-03-05") });
    expect(second.playCount).toBe(0);
    expect(second.lastPlayed).toBeUndefined();
  });
});
