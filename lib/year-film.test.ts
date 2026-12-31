import { describe, it, expect } from "vitest";
import type { YearReview } from "./year-review";
import { writeFilm } from "./year-film";

/** A year of `count` games, the first ones played most */
function yearOf(count: number, overrides: Partial<YearReview> = {}): YearReview {
  const games = Array.from({ length: count }, (_, i) => ({
    id: `g${i}`,
    name: `Game ${i}`,
    image: null,
    count: Math.max(1, Math.round(20 / (i + 1))),
  }));
  const plays = games.reduce((sum, g) => sum + g.count, 0);
  return {
    year: 2026,
    plays,
    days: 1,
    more: null,
    games,
    order: games.map((g) => g.id),
    firstDays: games.map((_, i) => `2026-${String(1 + Math.floor((i / count) * 12)).padStart(2, "0")}-05`),
    monthPlays: [plays, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    places: { count: 0, top: [] },
    months: [],
    biggestDay: null,
    streak: null,
    back: null,
    wonTogether: null,
    people: { count: 0, top: [], together: null, newcomers: [] },
    newGames: [],
    newLists: [],
    ...overrides,
  };
}

const person = (i: number, game: YearReview["games"][number]) => ({
  id: `p${i}`, name: `Person ${i}`, count: 9 - i, times: i ? null : 3, game,
});

function full(count: number): YearReview {
  const year = yearOf(count);
  return {
    ...year,
    biggestDay: { day: "2026-06-20", plays: 4, gameIds: ["g0", "g1"], people: ["Ann", "Bo"] },
    streak: { weeks: 5, from: "2026-08-01", to: "2026-09-05" },
    back: { game: year.games[2], since: 2020 },
    newGames: [year.games[1], { ...year.games[2], count: 0 }],
    people: {
      count: 12,
      top: [0, 1, 2].map((i) => person(i, year.games[i])),
      together: { ids: ["p0", "p2"], names: ["Person 0", "Person 2"], count: 5 },
      newcomers: [],
    },
    places: { count: 2, top: [{ name: "Home", count: 30, gameIds: ["g0", "g0"] }, { name: "Cabin", count: 1, gameIds: ["g3"] }] },
  };
}

describe("writeFilm", () => {
  it.each([
    ["one play", { ...yearOf(1), plays: 1, games: [{ ...yearOf(1).games[0], count: 1 }] }],
    ["few games", yearOf(3)],
    ["everything", full(40)],
    ["a great many games", full(400)],
  ])("keeps time with %s", (_, review) => {
    const film = writeFilm(review);

    // The camera never goes back, in time or along the shelf
    film.camera.slice(1).forEach(([time, box], i) => {
      expect(time).toBeGreaterThan(film.camera[i][0]);
      expect(box).toBeGreaterThanOrEqual(film.camera[i][1]);
    });
    expect(film.camera.at(-1)![1]).toBe(film.boxes.length - 1);
    // One thing is said at a time in each place; a caption fades for half a second
    for (const at of ["top", "low"] as const) {
      const said = film.captions.filter((c) => c.at === at);
      said.slice(1).forEach((caption, i) => expect(caption.from).toBeGreaterThanOrEqual(said[i].to - 0.001));
    }
    expect(film.captions.at(-1)!.from).toBeLessThan(film.length - 2);
    expect(film.length).toBeLessThan(70);
  });

  it("is short when there is little to tell", () => {
    const film = writeFilm(yearOf(1));

    expect(film.length).toBeLessThan(25);
    expect(film).toMatchObject({ people: null, places: null, day: null });
  });

  it("tells the moments in the order they happened", () => {
    const film = writeFilm(full(40));

    expect(film.captions.filter((c) => c.at === "low").map((c) => c.title)).toEqual([
      "Game 2 is back", "4 plays in one day", "5 weeks in a row", "2 new games",
    ]);
    expect(film.day).toMatchObject({ hops: [0, 1] });
    expect(film.boxes[film.day!.box].month).toBe(5);
    expect(film.people!.pair!.rows).toEqual([0, 2]);
    expect(film.people!.rows.map((r) => r.detail)).toEqual(["9 plays, Game 0 most", "8 plays", "7 plays"]);
  });

  it("draws the most played of many games, and still says how many there were", () => {
    const review = full(400);
    review.back = { game: review.games[399], since: 2020 };
    const film = writeFilm(review);

    expect(film.boxes).toHaveLength(91);
    expect(film.boxes.at(-1)!.id).toBe("g399");
    expect(film.captions.map((c) => c.title)).toContain("400 games");
  });

  it("skips the places when there is only one", () => {
    expect(writeFilm({ ...full(10), places: { count: 1, top: [{ name: "Home", count: 3, gameIds: ["g0"] }] } }).places).toBeNull();
  });
});
