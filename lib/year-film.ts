/**
 * The script of a year's film: what is said, when, and where the camera is, all
 * in seconds. Worked out from the review alone, so every year sets its own pace
 * and a year with few plays gets a short film. Pure: components/year-review/film
 * draws it.
 */
import type { YearReview } from "@/lib/year-review";
import { formatKey } from "@/lib/play-day";
import { counted } from "@/lib/utils";
import { nameSome } from "@/lib/year-shelf";

/** More boxes than this are too much for a phone, and for the eye */
const MAX_BOXES = 90;
const TITLE = 3.2;
/** How long a moment stays */
const MOMENT = 3.3;
/** Longest way along the shelf */
const MAX_PAN = 24;
const MAX_HOPS = 8;

export interface FilmBox {
  id: string;
  name: string;
  image: string | null;
  count: number;
  /** 0 to 11 */
  month: number;
}

export interface Caption {
  /** At the top, or low above the controls */
  at: "top" | "low";
  from: number;
  to: number;
  title: string;
  detail: string;
}

export interface FilmScript {
  year: number;
  /** In the order they come to the shelf */
  boxes: FilmBox[];
  months: { month: number; name: string; plays: number; before: number }[];
  /** Time and the box the camera is at, both only ever growing */
  camera: [time: number, box: number][];
  /** The biggest day: later games wait until it is over */
  day: { from: number; to: number; box: number; hops: number[] } | null;
  /** Boxes that must be on the shelf by a time */
  due: { box: number; time: number }[];
  captions: Caption[];
  /** The boxes leave the long shelf for the wall */
  wall: number;
  /** The light of the most played game is on */
  light: { from: number; to: number } | null;
  /** The most played game, in front */
  top: { box: number; from: number; to: number } | null;
  people: {
    from: number;
    to: number;
    rows: { name: string; detail: string; box: number }[];
    /** The two who shared a table most, by row */
    pair: { rows: number[]; from: number; to: number } | null;
  } | null;
  places: {
    from: number;
    to: number;
    rows: { name: string; count: number; boxes: number[] }[];
  } | null;
  length: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function writeFilm(review: YearReview): FilmScript {
  const { year, order, firstDays, people, biggestDay, streak, back, newGames, places } = review;

  // The most played, and those that a scene needs
  const kept = new Set([
    ...review.games.slice(0, MAX_BOXES).map((g) => g.id),
    ...people.top.map((p) => p.game.id),
    ...(back ? [back.game.id] : []),
  ]);
  const byId = new Map(review.games.map((game) => [game.id, game]));
  const shown = order.map((id, i) => ({ id, day: firstDays[i] })).filter(({ id }) => kept.has(id));
  const boxes = shown.map(({ id, day }) => {
    const { name, image, count } = byId.get(id)!;
    return { id, name, image, count, month: Number(day.slice(5, 7)) - 1 };
  });
  const boxOf = new Map(boxes.map((box, i) => [box.id, i]));
  const last = boxes.length - 1;
  /** The last box on the shelf on that day */
  const boxOn = (day: string) => Math.max(0, shown.filter((s) => s.day <= day).length - 1);

  let soFar = 0;
  const months = review.monthPlays.flatMap((plays, month) => {
    if (!plays) return [];
    const before = soFar;
    soFar += plays;
    return [{ month, name: formatKey(`${year}-${String(month + 1).padStart(2, "0")}`, { month: "long" }), plays: soFar, before }];
  });

  const captions: Caption[] = [
    { at: "top", from: 0.5, to: TITLE, title: `Our ${year}`, detail: "in board games" },
  ];
  const say = (from: number, to: number, title: string, detail: string, at: Caption["at"] = "top") =>
    captions.push({ at, from, to, title, detail });

  // Along the shelf, stopping at the moments in the order they happened
  const moments = [
    back && { kind: "back", box: boxOf.get(back.game.id)!, title: `${back.game.name} is back`, detail: `First play since ${back.since}` },
    biggestDay && {
      kind: "day",
      box: boxOn(biggestDay.day),
      title: `${biggestDay.plays} plays in one day`,
      detail:
        formatKey(biggestDay.day, { weekday: "long", month: "long", day: "numeric" }) +
        (biggestDay.people.length ? `, with ${nameSome(biggestDay.people)}` : ""),
    },
    streak && { kind: "streak", box: boxOn(streak.to), title: `${streak.weeks} weeks in a row`, detail: "With a play every week" },
    newGames.length > 0 && {
      kind: "new",
      box: last,
      title: counted(newGames.length, "new game"),
      detail:
        newGames.length === 1
          ? newGames[0].name
          : `${newGames.filter((g) => g.count > 0).length} of them played already`,
    },
  ]
    .filter((moment) => !!moment)
    .sort((a, b) => a.box - b.box);

  const travel = clamp(last * 0.42, 2.5, Math.max(6, MAX_PAN - moments.length * MOMENT));
  const wayTo = (boxesAway: number) => (last ? (boxesAway / last) * travel : 0);
  const camera: FilmScript["camera"] = [[0, 0], [TITLE, 0]];
  const due: FilmScript["due"] = [];
  let day: FilmScript["day"] = null;
  let time = TITLE;
  let at = 0;
  for (const { kind, box, title, detail } of moments) {
    const stop = Math.max(at, box - 0.5);
    time += Math.max(0.6, wayTo(stop - at));
    camera.push([time, stop]);
    due.push({ box, time: time + 0.5 });
    say(time, time + MOMENT, title, detail, "low");
    if (kind === "day") {
      const hops = biggestDay!.gameIds.flatMap((id) => boxOf.get(id) ?? []).slice(0, MAX_HOPS);
      day = { from: time, to: time + MOMENT, box, hops };
    }
    time += MOMENT;
    // Never quite still
    at = Math.max(stop, Math.min(last, stop + 1));
    camera.push([time, at]);
  }
  time = Math.max(time + Math.max(0.8, wayTo(last - at)), TITLE + 2.5);
  camera.push([time, last]);

  // All of them on the wall
  const wall = time;
  if (boxes.length > 3) {
    const differ = review.games.some((g) => g.count !== review.games[0].count);
    say(time + 3, time + 6.4, counted(review.games.length, "game"), differ ? "Bigger boxes were played more" : "");
    time += 6.2;
  } else time += 3.6;

  // The most played, then the people, both in its light
  const favourite = review.games[0];
  const met = people.top.length > 1;
  const lit = time;
  let top: FilmScript["top"] = null;
  if (favourite.count > 1) {
    say(time + 1.4, time + 5.2, favourite.name, `Most played, ${counted(favourite.count, "time")}`);
    top = { box: boxOf.get(favourite.id)!, from: time, to: time + 5.2 };
    time += 5.2;
  } else if (met) time += 1;

  let table: FilmScript["people"] = null;
  if (met) {
    const from = time;
    const rows = people.top.map((person) => ({
      name: person.name,
      detail: counted(person.count, "play") + (person.times ? `, ${person.game.name} most` : ""),
      box: boxOf.get(person.game.id)!,
    }));
    time += 3.6 + rows.length * 0.16;
    say(from + 0.7, time, "Around the table", `${people.count} people played with us`);
    const two = people.together;
    const pairRows = two ? two.ids.map((id) => people.top.findIndex((p) => p.id === id)) : [];
    let pair = null;
    if (two && !pairRows.includes(-1)) {
      pair = { rows: pairRows, from: time, to: time + 3.4 };
      say(time, time + 3.4, two.names.join(" and "), `Shared a table most, ${counted(two.count, "time")}`);
      time += 3.4;
    }
    table = { from, to: time, rows, pair };
  }
  const light = top || table ? { from: lit, to: time } : null;

  let where: FilmScript["places"] = null;
  if (places.count > 1) {
    const from = time;
    const rows = places.top.map(({ name, count, gameIds }) => ({
      name,
      count,
      boxes: gameIds.flatMap((id) => boxOf.get(id) ?? []),
    }));
    say(from + 1.4, from + 8, "Where we played", `${places.count} places in all`);
    time += 7.8;
    where = { from, to: time, rows: rows.filter((row) => row.boxes.length > 0) };
  }

  say(time + 2.2, Infinity, `${counted(review.plays, "play")} of ${counted(review.games.length, "game")}`, `That was ${year}`);
  return {
    year, boxes, months, camera, day, due, captions, wall, light, top, people: table, places: where, length: time + 6.2,
  };
}
