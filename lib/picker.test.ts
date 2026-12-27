import { describe, it, expect } from "vitest";
import {
  DECK_SIZE,
  NO_FILTERS,
  buildDeck,
  filterGames,
  pickReasons,
  playerFit,
  playersLabel,
  type PickGame,
} from "./picker";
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

describe("time and weight", () => {
  const games = [
    game("short", { maxPlaytime: 20 }),
    game("long", { maxPlaytime: 90 }),
    game("min-only", { minPlaytime: 45 }),
    game("untimed", { maxPlaytime: 0 }),
  ];

  it("keeps everything up to the limit, and games of unknown length", () => {
    expect(ids(filterGames(games, { ...NO_FILTERS, time: 60 }))).toEqual([
      "short",
      "min-only",
      "untimed",
    ]);
  });

  it("deals games of unknown length last", () => {
    const untimedFirst = [games[3], games[0]];
    const { deck } = buildDeck(untimedFirst, { ...NO_FILTERS, time: 60 });
    expect(ids(deck)).toEqual(["short", "untimed"]);
  });

  it("keeps games without a weight in every band", () => {
    const weighed = [
      game("light", { weight: 1.9 }),
      game("medium", { weight: 2 }),
      game("heavy", { weight: 3 }),
      game("unweighed", { weight: null }),
      game("zero", { weight: 0 }),
    ];
    const of = (weight: "light" | "medium" | "heavy" | null) =>
      ids(filterGames(weighed, { ...NO_FILTERS, weight }));
    expect(of("light")).toEqual(["light", "unweighed", "zero"]);
    expect(of("medium")).toEqual(["medium", "unweighed", "zero"]);
    expect(of("heavy")).toEqual(["heavy", "unweighed", "zero"]);
    expect(of(null)).toHaveLength(5);
  });
});

describe("player counts", () => {
  const best = game("best", { playerCounts: { best: ["4"], recommended: ["3", "4"] } });
  const fine = game("fine", { playerCounts: { best: ["2"], recommended: ["2", "4"] } });
  const unpolled = game("unpolled");
  const poor = game("poor", { playerCounts: { best: ["2"], recommended: ["2"] } });
  const all = [poor, unpolled, fine, best];

  it("rates the fit, reading + as that many or more", () => {
    expect(all.map((g) => playerFit(g, 4))).toEqual([-1, 0, 1, 2]);
    const crowd = game("crowd", { playerCounts: { best: ["5+"], recommended: ["5+"] } });
    expect([playerFit(crowd, 4), playerFit(crowd, 6), playerFit(crowd, 7)]).toEqual([-1, 2, 2]);
  });

  it("deals best, then recommended, and keeps games without a poll", () => {
    const { deck } = buildDeck(all, { ...NO_FILTERS, players: 4 });
    expect(ids(deck)).toEqual(["best", "fine", "unpolled", "poor"]);
    expect(deck[0].reasons).toEqual(["Best with 4"]);
  });

  it("narrows to best only when asked", () => {
    expect(ids(filterGames(all, { ...NO_FILTERS, players: 4, bestOnly: true }))).toEqual(["best"]);
    expect(filterGames(all, { ...NO_FILTERS, bestOnly: true })).toHaveLength(4);
  });
});

describe("buildDeck", () => {
  const now = Date.parse("2026-06-01");
  const many = Array.from({ length: 60 }, (_, i) =>
    game(String(i), { lastPlayed: i < 10 ? null : "2026-05-25" })
  );

  /** Repeatable random numbers (mulberry32) */
  const seeded = (seed: number) => () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it("caps the deck, says how many matched and varies between runs", () => {
    const one = buildDeck(many, NO_FILTERS, { random: seeded(1), now });
    const two = buildDeck(many, NO_FILTERS, { random: seeded(2), now });
    expect(one.matched).toBe(60);
    expect(one.deck).toHaveLength(DECK_SIZE);
    expect(new Set(ids(one.deck)).size).toBe(DECK_SIZE);
    expect(ids(one.deck).sort()).not.toEqual(ids(two.deck).sort());
  });

  it("draws never-played games more often than recent ones", () => {
    let boosted = 0;
    const random = seeded(3);
    for (let run = 0; run < 100; run++) {
      const { deck } = buildDeck(many, NO_FILTERS, { random, now });
      boosted += deck.filter((g) => g.lastPlayed === null).length;
    }
    // A plain draw would take 20 of 60, so 333 of these 1000 chances
    expect(boosted).toBeGreaterThan(500);
  });

  it("still deals some games of unknown length when more than a deck are timed", () => {
    const mixed = Array.from({ length: 60 }, (_, i) =>
      game(String(i), { maxPlaytime: i < 30 ? 30 : null })
    );
    const random = seeded(4);
    let untimed = 0;
    for (let run = 0; run < 50; run++) {
      const { deck } = buildDeck(mixed, { ...NO_FILTERS, time: 60 }, { random, now });
      const flags = deck.map((g) => !g.maxPlaytime);
      // Dealt after every timed one
      expect(flags).toEqual([...flags].sort((a, b) => Number(a) - Number(b)));
      untimed += flags.filter(Boolean).length;
    }
    expect(untimed).toBeGreaterThan(0);
    // Far less often than the even draw's 500
    expect(untimed).toBeLessThan(350);
  });

  it("says why, and nothing without a history", () => {
    expect(pickReasons(game("a", { lastPlayed: null }), null, now)).toEqual(["No plays logged"]);
    expect(pickReasons(game("b", { lastPlayed: "2026-01-01" }), null, now)).toEqual([
      "Not played lately",
    ]);
    expect(pickReasons(game("c", { lastPlayed: "2026-05-25" }), null, now)).toEqual([]);
    expect(pickReasons(game("d"), null, now)).toEqual([]);
  });
});

describe("getRatingColor", () => {
  it("goes from red through yellow to green, clamped to 4-8", () => {
    expect(getRatingColor(1)).toBe("rgb(220, 80, 60)");
    expect(getRatingColor(6)).toBe("rgb(220, 180, 40)");
    expect(getRatingColor(10)).toBe("rgb(80, 200, 80)");
  });
});
