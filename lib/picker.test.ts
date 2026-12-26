import { describe, it, expect } from "vitest";
import { NO_FILTERS, filterGames, playersLabel, type PickGame } from "./picker";
import { getRatingColor } from "./utils";

const game = (id: string, over: Partial<PickGame> = {}) =>
  ({ id, categories: [], mechanics: [], isExpansion: false, ...over }) as unknown as PickGame;

const ids = (games: PickGame[]) => games.map((g) => g.id);

describe("filterGames", () => {
  const games = [
    game("solo", { minPlayers: 1, maxPlayers: 1 }),
    game("seven", { minPlayers: 2, maxPlayers: 7 }),
    game("big", { minPlayers: 8, maxPlayers: 20 }),
    game("six", { minPlayers: 2, maxPlayers: 6 }),
  ];

  it("reads 7 players as seven or more", () => {
    expect(ids(filterGames(games, { ...NO_FILTERS, players: 7 }))).toEqual(["seven", "big"]);
    expect(playersLabel(7)).toBe("7+");
  });

  it("matches other player counts exactly", () => {
    expect(ids(filterGames(games, { ...NO_FILTERS, players: 6 }))).toEqual(["seven", "six"]);
  });

  it("leaves out expansions unless asked", () => {
    const expansion = [game("exp", { isExpansion: true })];
    expect(filterGames(expansion, NO_FILTERS)).toEqual([]);
    expect(filterGames(expansion, { ...NO_FILTERS, includeExpansions: true })).toEqual(expansion);
  });
});

describe("getRatingColor", () => {
  it("goes from red through yellow to green, clamped to 4-8", () => {
    expect(getRatingColor(1)).toBe("rgb(220, 80, 60)");
    expect(getRatingColor(6)).toBe("rgb(220, 180, 40)");
    expect(getRatingColor(10)).toBe("rgb(80, 200, 80)");
  });
});
