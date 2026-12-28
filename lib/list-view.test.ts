import { describe, it, expect } from "vitest";
import {
  NO_FILTERS,
  filterGames,
  listViewQuery,
  parseListView,
  sortGames,
  type ListFilters,
} from "./list-view";
import { groupGamesByBaseGame, toListGame, type GameListData } from "./game-data";
import { gameData } from "@/test/factories";

const game = (name: string, data: Partial<GameListData> = {}): GameListData => ({
  ...toListGame(gameData({ id: name, name })),
  ...data,
});
const names = (games: GameListData[]) => games.map((g) => g.name);
const user = { canSeePlays: true, isAutomatic: false };
const anonymous = { canSeePlays: false, isAutomatic: false };
const parse = (query: string, options = user) =>
  parseListView(new URLSearchParams(query), options);

describe("filterGames", () => {
  const games = [
    game("duel", {
      minPlayers: 2, maxPlayers: 2, maxPlaytime: 30, weight: 2, minAge: 8,
      categories: ["Card Game"], mechanics: ["Drafting"], designers: ["Ann"], playCount: 3,
    }),
    game("party", {
      minPlayers: 4, maxPlayers: 10, maxPlaytime: 45, weight: 1.2, minAge: 12,
      categories: ["Party Game"], mechanics: ["Voting"], designers: ["Bo"], playCount: 0,
    }),
    game("unknown", { minPlayers: 0, maxPlayers: 0, weight: 0, minAge: null }),
  ];
  const run = (filters: Partial<ListFilters>, q = "") =>
    filterGames(games, { ...NO_FILTERS, ...filters, q });

  it.each<[Partial<ListFilters>, string[]]>([
    [{ players: "2" }, ["duel"]],
    [{ players: "5" }, ["party"]],
    [{ players: "7+" }, ["party"]],
    [{ time: "quick" }, ["duel"]],
    [{ time: "medium" }, ["party"]],
    [{ weight: "light" }, ["duel", "party"]],
    [{ weight: "heavy" }, []],
    [{ age: 10 }, ["duel"]],
    [{ category: "Party Game" }, ["party"]],
    [{ mechanic: "Drafting" }, ["duel"]],
    [{ designer: "Bo" }, ["party"]],
    [{ neverPlayed: true }, ["party"]],
    [{ players: "4", designer: "Ann" }, []],
  ])("%o", (filters, expected) => {
    expect(names(run(filters).matches)).toEqual(expected);
  });

  it("counts the games left out only because a value is unknown", () => {
    expect(run({ players: "2" }).unknown).toBe(1);
    expect(run({ weight: "heavy" }).unknown).toBe(1);
    // A known mismatch outweighs an unknown
    expect(run({ players: "2" }, "zzz").unknown).toBe(0);
    expect(run({}).unknown).toBe(0);
  });
});

describe("sortGames", () => {
  it("puts previously owned games between owned and never owned ones", () => {
    const games = [
      game("never", { isInPrimaryCollection: false }),
      game("sold", { isInPrimaryCollection: false, previouslyOwned: true }),
      game("owned", { isInPrimaryCollection: true }),
    ];
    expect(names(sortGames(games, "inCollection", "desc"))).toEqual(["owned", "sold", "never"]);
  });

  const games = [
    game("b", { rating: 6, yearPublished: 2000, playCount: 0, lastPlayed: null, addedAt: "2025-02-01" }),
    game("c", { rating: null, yearPublished: null }),
    game("a", { rating: 8, yearPublished: 1990, playCount: 5, lastPlayed: "2025-05-05", addedAt: "2025-01-01" }),
  ];

  it.each([
    ["name", "asc", "abc"],
    ["rating", "desc", "abc"],
    ["rating", "asc", "bac"],
    ["year", "desc", "bac"],
    ["lastPlayed", "desc", "abc"],
    ["plays", "desc", "abc"],
    ["plays", "asc", "bac"],
    ["added", "desc", "bac"],
    ["default", "asc", "bca"],
  ] as const)("by %s %s, unknown last", (sort, dir, expected) => {
    expect(names(sortGames(games, sort, dir)).join("")).toBe(expected);
  });
});

describe("URL state", () => {
  it("round-trips every setting and keeps the share token", () => {
    const query =
      "token=tok&q=az&players=7%2B&time=long&weight=heavy&age=10&category=Card+Game" +
      "&mechanic=Drafting&designer=Ann&played=never&sort=plays&dir=asc&group=0";
    const view = parse(query);

    expect(view).toMatchObject({ players: "7+", age: 10, neverPlayed: true, grouped: false });
    expect(listViewQuery(new URLSearchParams(query), view, user)).toBe(`?${query}`);
  });

  it("writes nothing for the default view", () => {
    expect(listViewQuery(new URLSearchParams(), parse(""), user)).toBe("");
    expect(parse("")).toMatchObject({ sort: "name", dir: "asc" });
    expect(parse("sort=rating").dir).toBe("desc");
  });

  it("ignores values it does not know", () => {
    expect(parse("players=99&time=x&weight=x&age=7&sort=toString&dir=up")).toEqual(parse(""));
  });

  it.each(["played=never", "sort=plays", "sort=lastPlayed"])(
    "gives anonymous visitors no %s",
    (query) => {
      expect(parse(query, anonymous)).toEqual(parse("", anonymous));
    }
  );

  it("keeps an automatic list's own order by default", () => {
    const automatic = { canSeePlays: false, isAutomatic: true };
    expect(parse("", automatic).sort).toBe("default");
    expect(parse("sort=added", automatic).sort).toBe("default");
    expect(parse("sort=default").sort).toBe("name");
  });
});

describe("grouping a filtered list", () => {
  const base = game("base");
  const exp = game("exp", {
    isExpansion: true,
    expandsGames: [{ id: "base", name: "base", inCollection: true }],
  });

  it("does not report a filtered-out base game as missing", () => {
    expect(groupGamesByBaseGame([exp], [base, exp])).toMatchObject([
      { baseGame: { id: "exp" }, isOrphanedExpansion: false },
    ]);
    expect(groupGamesByBaseGame([exp])[0].isOrphanedExpansion).toBe(true);
  });
});
