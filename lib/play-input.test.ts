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
    ["expansionIds", [5]],
    ["expansionIds", Array(101).fill("1")],
  ])("rejects a bad %s", (field, value) => {
    expect(() => checkPlayInput({ [field]: value })).toThrow(
      expect.objectContaining({ status: 400 })
    );
  });
});
