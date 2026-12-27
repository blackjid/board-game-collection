import { describe, it, expect } from "vitest";
import { applyOutcome, parseScore, suggestWinners } from "./play-result";

const scored = (...scores: (number | null)[]) => scores.map((score, i) => ({ id: `p${i}`, score }));
const ids = (set: Set<string> | null) => set && [...set];

describe("parseScore", () => {
  it.each([
    ["", null],
    [" 12 ", 12],
    ["-3", -3],
    ["2,5", 2.5],
    [".5", 0.5],
  ])("reads %j", (text, score) => expect(parseScore(text)).toBe(score));

  it.each(["-", "a", "1e3", "0x10", "1.2.3", "9999999999"])("rejects %j", (text) =>
    expect(parseScore(text)).toBeNaN()
  );
});

describe("suggestWinners", () => {
  it("needs two scores", () => {
    expect(suggestWinners(scored(3, null))).toBeNull();
    expect(suggestWinners(scored(3, NaN))).toBeNull();
  });

  it("takes the highest, or the lowest, ties included", () => {
    expect(ids(suggestWinners(scored(3, 9, 9, null)))).toEqual(["p1", "p2"]);
    expect(ids(suggestWinners(scored(3, -1, 9), { lowestWins: true }))).toEqual(["p1"]);
  });

  it("compares teams by their average and takes every member", () => {
    const players = [
      { id: "a1", score: 10, team: "A" },
      { id: "a2", score: null, team: "A" },
      { id: "b1", score: 8, team: "B" },
      { id: "b2", score: 8, team: "B" },
    ];

    expect(ids(suggestWinners(players, { teams: true }))).toEqual(["a1", "a2"]);
    expect(suggestWinners(players.slice(2), { teams: true })).toBeNull();
  });
});

describe("applyOutcome", () => {
  const rows = [
    { isWinner: true, team: "A" },
    { isWinner: false, team: "A" },
    { isWinner: false, team: "B" },
  ];
  const winners = (outcome: string | null) => applyOutcome(outcome, rows).map((r) => r.isWinner);

  it("makes co-op all or nobody, a team whole, and leaves competitive alone", () => {
    expect(winners("coop_won")).toEqual([true, true, true]);
    expect(winners("coop_lost")).toEqual([false, false, false]);
    expect(winners("team")).toEqual([true, true, false]);
    expect(winners(null)).toEqual([true, false, false]);
  });
});
