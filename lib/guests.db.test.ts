// @vitest-environment node
// Real database: guests become players, and players belong to users
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");

describe("guests and linked users against a real database", () => {
  let db: TestDb;
  let guests: typeof import("./guests");
  let players: typeof import("./players");

  beforeAll(async () => {
    db = await createTestDb();
    guests = await import("./guests");
    players = await import("./players");
    await db.prisma.game.createMany({ data: [{ id: "1", name: "Azul" }, { id: "2", name: "Catan" }] });
  });
  afterAll(() => db.cleanup());
  beforeEach(async () => {
    await db.prisma.gamePlay.deleteMany();
    await db.prisma.player.deleteMany();
    await db.prisma.user.deleteMany();
  });

  const play = (day: string, rows: { name: string; playerId?: string; isWinner?: boolean }[], gameId = "1") =>
    db.prisma.gamePlay.create({
      data: { gameId, playedAt: new Date(day), players: { create: rows } },
      include: { players: true },
    });
  const player = (displayName: string, extra = {}) =>
    db.prisma.player.create({ data: { displayName, ...extra } });
  const user = (id: string) =>
    db.prisma.user.create({ data: { id, email: `${id}@x`, passwordHash: "h" } });

  // ============================================================================
  // Listing
  // ============================================================================

  it("groups guests by name, whatever its case, and tells who has a namesake", async () => {
    const sam = await player("Sam");
    await play("2026-01-01", [{ name: "SAM" }, { name: "Ann", playerId: (await player("Ann")).id }]);
    await play("2026-02-01", [{ name: "sam " }, { name: "Lena" }], "2");

    const [first, second, ...rest] = await guests.listGuests();

    expect(rest).toEqual([]);
    expect(first).toMatchObject({ key: "sam", name: "sam", namesakes: [{ id: sam.id, name: "Sam" }] });
    expect(first.plays.map((p) => [p.gameName, p.others])).toEqual([["Catan", ["Lena"]], ["Azul", ["Ann"]]]);
    expect(second).toMatchObject({ name: "Lena", namesakes: [] });
    expect((await guests.listGuests("LENA")).map((g) => g.name)).toEqual(["Lena"]);
  });

  // ============================================================================
  // Tracking
  // ============================================================================

  it("creates one player with all the plays, and keeps the stored names", async () => {
    await play("2026-01-01", [{ name: "SAM", isWinner: true }]);
    await play("2026-02-01", [{ name: "Sam" }, { name: "Lena" }]);

    expect(await guests.trackGuests([{ name: "Sam" }, { name: "Lena" }])).toEqual({
      players: 2,
      plays: 3,
      skipped: 0,
    });

    const all = await players.listPlayers();
    expect(all.map((p) => [p.displayName, p.playCount])).toEqual([["Lena", 1], ["Sam", 2]]);
    const rows = await db.prisma.gamePlayPlayer.findMany({ where: { player: { displayName: "Sam" } } });
    expect(rows.map((r) => r.name).sort()).toEqual(["SAM", "Sam"]);
    expect(await guests.listGuests()).toEqual([]);
  });

  it("links only the chosen plays", async () => {
    const one = await play("2026-01-01", [{ name: "Sam" }]);
    await play("2026-02-01", [{ name: "Sam" }]);

    await guests.trackGuests([{ name: "Sam", rowIds: [one.players[0].id] }]);

    expect((await guests.listGuests())[0].plays).toHaveLength(1);
  });

  it("never lists a player twice in a play", async () => {
    const sam = await player("Sam");
    await play("2026-01-01", [{ name: "Sam", playerId: sam.id }, { name: "Sam" }]);
    await play("2026-02-01", [{ name: "Sam" }, { name: "sam" }]);
    await play("2026-03-01", [{ name: "Sam" }]);

    expect(await guests.trackGuests([{ name: "Sam", playerId: sam.id }])).toMatchObject({ plays: 1, skipped: 3 });
  });

  it("does not guess who a namesake is, and then saves nothing", async () => {
    await player("Sam");
    await play("2026-01-01", [{ name: "Sam" }, { name: "Lena" }]);

    await expect(guests.trackGuests([{ name: "Lena" }, { name: "Sam" }])).rejects.toMatchObject({ status: 409 });
    expect(await db.prisma.player.count()).toBe(1);

    // Asked, and it is somebody else
    await guests.trackGuests([{ name: "Sam", playerId: null }]);
    expect(await db.prisma.player.count({ where: { displayName: "Sam" } })).toBe(2);
  });

  it("refuses a guest that is gone", async () => {
    await expect(guests.trackGuests([{ name: "Sam" }])).rejects.toMatchObject({ status: 409 });
  });

  // ============================================================================
  // The user a player signs in as
  // ============================================================================

  it("links a user to one player, and lets go when the user is deleted", async () => {
    await user("u1");
    const ann = await player("Ann");
    const bo = await player("Bo");

    await players.updatePlayer(ann.id, { userId: "u1" });
    expect(await players.getPlayerIdOfUser("u1")).toBe(ann.id);
    await expect(players.updatePlayer(bo.id, { userId: "u1" })).rejects.toThrow("already linked to Ann");
    await expect(players.updatePlayer(bo.id, { userId: "nobody" })).rejects.toMatchObject({ status: 409 });
    // Another change keeps the link
    expect((await players.updatePlayer(ann.id, { firstName: "Anna" })).userId).toBe("u1");

    await db.prisma.user.delete({ where: { id: "u1" } });
    expect((await players.getPlayerById(ann.id))?.userId).toBeNull();
  });

  it("keeps the link when players are merged, and refuses to merge two users", async () => {
    await user("u1");
    await user("u2");
    const from = await player("Annie", { userId: "u1" });
    const into = await player("Ann");
    await players.mergePlayers(from.id, into.id);
    expect(await players.getPlayerIdOfUser("u1")).toBe(into.id);

    const other = await player("Bo", { userId: "u2" });
    await expect(players.mergePlayers(other.id, into.id)).rejects.toMatchObject({ status: 409 });
    expect(await db.prisma.player.count()).toBe(2);
  });

  it("offers whoever logs the play first", async () => {
    await user("u1");
    const ann = await player("Ann", { userId: "u1" });
    const bo = await player("Bo");
    await play("2026-01-01", [{ name: "Bo", playerId: bo.id }]);
    const { getPlayDefaults } = await import("./play-defaults");

    const { recentPlayers } = await getPlayDefaults(undefined, "u1");

    expect(recentPlayers.map((p) => [p.playerId, p.isYou])).toEqual([[ann.id, true], [bo.id, undefined]]);
  });
});
