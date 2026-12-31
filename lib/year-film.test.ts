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
  id: `p${i}`, name: `Person ${i}`, count: 9 - i, times: i ? null : 3, games: 4, gameIds: [game.id, "g3"], game,
});

function full(count: number): YearReview {
  const year = yearOf(count);
  return {
    ...year,
    biggestDay: { day: "2026-06-20", plays: 4, gameIds: ["g0", "g1"], people: ["Ann (1)", "Bo", "Cy (1)", "Cy (2)"] },
    streak: { weeks: 5, from: "2026-08-01", to: "2026-09-05" },
    back: { game: year.games[2], since: 2020 },
    newGames: [year.games[1], { ...year.games[2], count: 0 }],
    people: {
      count: 12,
      top: [0, 1, 2].map((i) => person(i, year.games[i])),
      together: { ids: ["p0", "p2"], names: ["Person 0", "Person 2"], count: 5, games: [{ id: "g3", count: 4 }, { id: "g1", count: 1 }] },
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
    expect(film.length).toBeLessThan(75);
  });

  it("is short when there is little to tell", () => {
    const film = writeFilm(yearOf(1));

    expect(film.length).toBeLessThan(25);
    expect(film).toMatchObject({ people: null, places: null, day: null });
  });

  it("tells the moments in the order they happened", () => {
    const film = writeFilm(full(40));

    expect(film.captions.filter((c) => c.at === "low").map((c) => c.title)).toEqual([
      "Game 2 is back", "4 plays in one day", "5 weeks in a row",
    ]);
    expect(film.day!.boxes).toEqual([0, 1]);
    // Numbers only for those who share a name there
    expect(film.captions.find((c) => c.names)!.names).toBe("Ann, Bo, Cy\u00a0(1) and Cy\u00a0(2)");
    // Named the moment its colours return
    expect(film.captions.find((c) => c.title === "Game 2 is back")!.from).toBe(film.back!.from);
    expect(film.boxes[film.back!.box].id).toBe("g2");
    expect(film.fresh!.boxes.map((i) => film.boxes[i].id)).toEqual(["g1"]);
    expect(film.fresh!.from).toBeGreaterThan(film.wall);
    // Later games wait, so the month on screen is the month of the moment
    const day = film.due.find((d) => d.time > film.day!.from)!;
    expect(film.boxes[day.box].month).toBe(5);
    expect(day.until).toBeGreaterThan(film.day!.from + 3);
  });

  it("fills a shelf for each person, below those of the places, who played most last", () => {
    const { places, people } = writeFilm(full(40));

    expect(people!.from).toBeGreaterThanOrEqual(places!.to);
    expect(people!.rows.map((r) => [r.name, r.plays, r.boxes])).toEqual([
      ["Person\u00a02", "7 plays", [2, 3]], ["Person\u00a01", "8 plays", [1, 3]], ["Person\u00a00", "9 plays", [0, 3]],
    ]);
    expect(people!.rows.at(-1)!.at).toBeLessThan(people!.to - 2);
  });

  it("says how many more there were on a day with a crowd", () => {
    const review = full(40);
    review.biggestDay!.people = Array.from({ length: 40 }, (_, i) => `P${i}`);

    expect(writeFilm(review).captions.find((c) => c.names)!.names).toMatch(/^P0, .*, P9 and 30 more$/);
  });

  it("brings the shelves of the two who played together most to one, with their games", () => {
    const { people, pair, captions } = writeFilm(full(40));

    expect(pair!.from).toBeGreaterThanOrEqual(people!.to);
    expect(pair).toMatchObject({ boxes: [{ box: 3, big: true }, { box: 1, big: false }], rows: [2, 0] });
    expect(captions).toContainEqual(expect.objectContaining({ title: "Person\u00a00 and Person\u00a02", detail: "5 plays together, 2 games" }));
  });

  it("does not call one of several equals the most played", () => {
    const review = yearOf(4);
    review.games.forEach((g) => (g.count = 3));

    expect(writeFilm(review).captions.map((c) => c.detail)).toEqual(
      expect.arrayContaining(["3 times each", "One of the most played, 3 times"])
    );
  });

  it.each([[0, "Not played yet"], [1, "We played 1 of them"], [2, "We played them all"]])("says that %i of two new games were played", (played, words) => {
    const newGames = yearOf(2).games.map((g, i) => ({ ...g, count: i < played ? 1 : 0 }));

    expect(writeFilm(yearOf(5, { newGames })).captions.map((c) => c.detail)).toContain(words);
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
