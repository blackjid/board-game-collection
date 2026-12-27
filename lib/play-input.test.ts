import { describe, it, expect } from "vitest";
import { checkPlayInput } from "./play-input";

describe("checkPlayInput", () => {
  it("accepts what the play dialogs send, with fields filled or cleared", () => {
    const players = [{ name: "Ann", playerId: "p1", isWinner: true }];
    expect(() =>
      checkPlayInput({ playedAt: "2026-01-01T12:00:00.000Z", duration: 60, players, expansionIds: ["2"] })
    ).not.toThrow();
    expect(() =>
      checkPlayInput({ location: null, savedLocationId: null, duration: null, notes: null })
    ).not.toThrow();
  });

  it("accepts scores and teams, and refuses teams outside team play", () => {
    const players = [{ name: "Ann", score: -2.5, team: "A" }];

    expect(() => checkPlayInput({ outcome: "team", players })).not.toThrow();
    expect(() => checkPlayInput({ outcome: "coop_won", players })).toThrow("team result type");
    expect(() => checkPlayInput({ outcome: null, players })).toThrow("team result type");
  });

  it.each([
    ["playedAt", 5],
    ["location", "x".repeat(201)],
    ["savedLocationId", 1],
    ["notes", "x".repeat(5001)],
    ["duration", "60"],
    ["duration", 1.5],
    ["duration", 100_001],
    ["players", "Ann"],
    ["players", Array(51).fill({ name: "a" })],
    ["players", [null]],
    ["players", [{ name: 5 }]],
    ["players", [{ name: "x".repeat(101) }]],
    ["players", [{ name: "a", isWinner: "yes" }]],
    ["players", [{ name: "a", score: "3" }]],
    ["players", [{ name: "a", score: Infinity }]],
    ["players", [{ name: "a", score: 1e12 }]],
    ["players", [{ name: "a", team: "x".repeat(21) }]],
    ["outcome", "won"],
    ["outcome", "team"], // without the players
    ["expansionIds", [5]],
    ["expansionIds", Array(101).fill("1")],
  ])("rejects a bad %s", (field, value) => {
    expect(() => checkPlayInput({ [field]: value })).toThrow(
      expect.objectContaining({ status: 400 })
    );
  });
});
