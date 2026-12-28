import { describe, it, expect } from "vitest";
import { ruleSentence, type RuleType } from "./smart-list-rules";

describe("ruleSentence", () => {
  it.each<[RuleType, number, string]>([
    ["top_played", 10, "The 10 games played most"],
    ["top_played", 1, "The game played most"],
    ["never_played", 0, "Games nobody has played yet"],
    ["not_played_recently", 1, "Games not played for a month"],
    ["recently_added", 5, "The 5 newest games"],
    ["quick", 30, "Games over within 30 minutes"],
    ["best_at", 1, "Games best with 1 player"],
    ["best_at", 7, "Games best with 7 or more players"],
  ])("says %s %i", (type, value, sentence) => {
    expect(ruleSentence({ type, value })).toBe(sentence);
  });
});
