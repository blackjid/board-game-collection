import { describe, it, expect } from "vitest";
import { computeResults, orderForPlayer, tiedForFirst } from "./pick-sessions";
import type { PickGame } from "./picker";

const players = [
  { id: "a", name: "Ann" },
  { id: "b", name: "Bob" },
  { id: "c", name: "Cat" },
];
const vote = (playerId: string, gameId: string, decision = "like") => ({ playerId, gameId, decision });

describe("computeResults", () => {
  it("counts a must play as two likes", () => {
    const results = computeResults(["g1", "g2"], players, [
      vote("a", "g1"),
      vote("b", "g2", "pick"),
      vote("c", "g1", "skip"),
      vote("c", "g2", "skip"),
    ]);
    expect(results.rankedResults.map((r) => r.id)).toEqual(["g2", "g1"]);
    expect(tiedForFirst(results)).toEqual([]);
  });

  it("finds the games sharing first place", () => {
    const results = computeResults(["g1", "g2", "g3"], players, [
      vote("a", "g1", "pick"),
      vote("a", "g2"),
      vote("b", "g2"),
      vote("c", "g3"),
    ]);
    expect(tiedForFirst(results).sort()).toEqual(["g1", "g2"]);
  });

  it("does not tie a unanimous match with a higher score that is not", () => {
    const results = computeResults(["g1", "g2"], players.slice(0, 2), [
      vote("a", "g1"),
      vote("b", "g1"),
      vote("a", "g2", "pick"),
      vote("b", "g2", "skip"),
    ]);
    expect(tiedForFirst(results)).toEqual([]);
  });

  it("has no tie without votes", () => {
    expect(tiedForFirst(computeResults(["g1"], players, []))).toEqual([]);
  });
});

describe("orderForPlayer", () => {
  const games = Array.from(
    { length: 20 },
    (_, i) => ({ id: `g${i}`, maxPlaytime: i === 0 ? null : 30 }) as PickGame
  );
  const order = (player: string) => orderForPlayer(games, player, { time: 60 }).map((g) => g.id);

  it("shuffles the same games differently per player, the same way every time", () => {
    expect(order("a")).toEqual(order("a"));
    expect(order("a")).not.toEqual(order("b"));
    expect(order("a").sort()).toEqual(order("b").sort());
  });

  it("keeps a game of unknown length last for everyone", () => {
    expect(order("a").at(-1)).toBe("g0");
    expect(order("b").at(-1)).toBe("g0");
  });
});
