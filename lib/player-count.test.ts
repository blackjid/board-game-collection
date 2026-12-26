import { describe, it, expect } from "vitest";
import { formatPlayerCounts, playerCounts, type PlayerCountPoll } from "./player-count";

describe("playerCounts", () => {
  it("reads best and recommended from the votes", () => {
    const poll: PlayerCountPoll = [
      ["1", 0, 2, 600], // neither
      ["2", 10, 30, 20], // recommended
      ["3", 50, 30, 5], // best
      ["4", 30, 30, 0], // a tie is not "best"
      ["4+", 0, 40, 10], // five or more
    ];

    expect(playerCounts(JSON.stringify(poll))).toEqual({
      best: ["3"],
      recommended: ["2", "3", "4", "5+"],
    });
  });

  it.each([null, "", "not json", "[]", '[["1",0,0,3]]'])("is null for %j", (json) => {
    expect(playerCounts(json)).toBeNull();
  });
});

describe("formatPlayerCounts", () => {
  it.each([
    [["3"], "3"],
    [["2", "3", "4"], "2–4"],
    [["1", "3", "4", "6"], "1, 3–4, 6"],
    [["4", "5+"], "4+"],
    [["2", "5+"], "2, 5+"],
  ])("%j -> %s", (counts, text) => {
    expect(formatPlayerCounts(counts)).toBe(text);
  });
});
