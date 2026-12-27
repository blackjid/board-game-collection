import { describe, it, expect } from "vitest";
import { formatPlayerCounts, playerCounts, type PlayerCountPoll, playerTag } from "./player-count";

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

describe("playerTag", () => {
  const parts = (min: number | null, max: number | null, best: string[] = []) => {
    const tag = playerTag(min, max, best);
    return tag && [tag.low, tag.best, tag.high];
  };

  it.each([
    ["a best range", 2, 7, ["4", "5"], ["2", "4–5", "7"], "2 to 7 players, best with 4 to 5"],
    ["separate best counts", 2, 8, ["6", "8"], ["2", "6, 8", null], "2 to 8 players, best with 6 or 8"],
    ["best at the fewest", 2, 4, ["2"], [null, "2", "4"], "2 to 4 players, best with 2"],
    ["one player count", 2, 2, ["2"], [null, "2", null], "2 players, best with 2"],
    ["no best", 3, 6, [], ["3–6", null, null], "3 to 6 players"],
    ["no best, solo only", 1, 1, [], ["1", null, null], "1 player"],
    ["best outside the box", 2, 4, ["6"], ["2–4", null, null], "2 to 4 players, best with 6"],
    ["best partly outside", 2, 4, ["4", "5"], ["2", "4", null], "2 to 4 players, best with 4 to 5"],
    ["an open-ended best", 2, 8, ["5+"], ["2", "5–8", null], "2 to 8 players, best with 5 or more"],
    ["no most, no best", 2, null, [], ["2+", null, null], "at least 2 players"],
    ["no most, open best", 2, null, ["5+"], ["2", "5+", null], "at least 2 players, best with 5 or more"],
    ["no fewest", null, 6, [], ["up to 6", null, null], "up to 6 players"],
    ["only a best", null, null, ["3"], [null, "3", "+"], "Best with 3 players"],
    ["no most", 2, null, ["4"], ["2", "4", "+"], "at least 2 players, best with 4"],
    ["reversed ends", 7, 2, ["4"], ["2", "4", "7"], "2 to 7 players, best with 4"],
  ])("handles %s", (_, min, max, best, expected, label) => {
    expect(parts(min, max, best)).toEqual(expected);
    expect(playerTag(min, max, best)!.label).toBe(label);
  });

  it("is null when nothing is known", () => {
    expect(playerTag(null, null)).toBeNull();
    expect(playerTag(0, 0, [])).toBeNull();
  });
});
