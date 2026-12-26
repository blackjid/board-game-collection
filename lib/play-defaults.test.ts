import { describe, it, expect } from "vitest";
import { matchSessionPlayers } from "./play-defaults";

const player = (id: string, displayName: string, lastName: string | null = null) => ({
  id,
  displayName,
  firstName: lastName && displayName,
  lastName,
});
const players = [
  player("1", "Ann"),
  player("2", "Pili", "Araya"),
  player("3", "Pili", "Bravo"),
];
const labels = new Map([["1", "Ann"], ["2", "Pili Araya"], ["3", "Pili Bravo"]]);
const match = (...names: string[]) => matchSessionPlayers(names, players, labels);

describe("matchSessionPlayers", () => {
  it("links a name only one player answers to, ignoring case and spaces", () => {
    expect(match(" ann ")).toEqual([{ name: "Ann", playerId: "1", isGuest: false }]);
    expect(match("pili bravo")[0]).toMatchObject({ playerId: "3" });
  });

  it("never guesses between players who share a name", () => {
    const [pili] = match("Pili");
    expect(pili.playerId).toBeNull();
    expect(pili.choices?.map((c) => c.playerId)).toEqual(["2", "3"]);
  });

  it("asks when two typed names mean the same player", () => {
    const rows = match("Pili Araya", "Ann", "ANN");
    expect(rows[0].playerId).toBe("2");
    expect(rows.slice(1).map((r) => [r.playerId, r.choices?.length])).toEqual([[null, 1], [null, 1]]);
  });

  it("leaves unknown names as guests; no accent or partial matches", () => {
    expect(match("Án", "An", "Zoe").every((r) => r.isGuest && !r.playerId)).toBe(true);
  });
});
