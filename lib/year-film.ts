/**
 * The script of a year's film: what is said, when, and where the camera is, all
 * in seconds. Worked out from the review alone, so every year sets its own pace
 * and a year with few plays gets a short film. Pure: components/year-review/film
 * draws it.
 */
import type { YearReview } from "@/lib/year-review";
import { playerColor } from "@/lib/player-colors";
import { formatKey } from "@/lib/play-day";
import { counted } from "@/lib/utils";
import { nameSome } from "@/lib/year-shelf";

/** More boxes than this are too much for a phone, and for the eye */
const MAX_BOXES = 90;
const TITLE = 3.2;
/** How long a moment stays */
const MOMENT = 3.5;
/** Longest way along the shelf */
const MAX_PAN = 24;
const MAX_DAY = 12;
const MAX_SHARED = 16;
/** More pieces than this are a crowd all the same */
const MAX_PIECES = 40;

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

/** A person as a playing piece */
export interface Piece {
  color: string;
  letter: string;
}

export interface FilmScript {
  year: number;
  /** In the order they come to the shelf */
  boxes: FilmBox[];
  months: { month: number; name: string; plays: number; before: number }[];
  /** Time and the box the camera is at, both only ever growing */
  camera: [time: number, box: number][];
  /** The biggest day: a box for each play, and the colours of who was there */
  day: { from: number; to: number; boxes: number[]; people: Piece[] } | null;
  /** The game that came back after years */
  back: { box: number; from: number; to: number } | null;
  /** Boxes that must be on the shelf by a time; later ones wait `until` the moment is over */
  due: { box: number; time: number; until: number }[];
  captions: Caption[];
  /** The boxes leave the long shelf for the wall */
  wall: number;
  /** The new games step forward from the wall */
  fresh: { from: number; to: number; boxes: number[] } | null;
  /** The light of the most played game is on */
  light: { from: number; to: number } | null;
  /** The most played game, in front */
  top: { box: number; from: number; to: number } | null;
  people: {
    from: number;
    to: number;
    rows: { name: string; plays: string; detail: string; box: number; color: string }[];
    /** The colours of all others */
    others: string[];
  } | null;
  /** The two who played together most, with the games they shared, `big` ones more than once */
  pair: {
    from: number;
    to: number;
    boxes: { box: number; big: boolean }[];
    people: { name: string; row: number; color: string }[];
  } | null;
  places: {
    from: number;
    to: number;
    rows: { name: string; count: number; boxes: number[] }[];
  } | null;
  length: number;
}

/** What someone played, said so that it is clearly a part of all their plays */
function favouriteOf({ count, times, games, game }: YearReview["people"]["top"][number]) {
  if (games === 1) return count > 1 ? `All of them ${game.name}` : game.name;
  return times ? `${times} of them ${game.name}` : `${games} different games`;
}

const pieceOf = (name: string, color: number): Piece => ({ color: playerColor(color), letter: [...name][0]?.toUpperCase() ?? "" });

const triedOf = (played: number, all: number) =>
  played === 0 ? "Not played yet" : played === all ? "We played them all" : `We played ${played} of them`;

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
        (biggestDay.people.length > 3 ? `, ${biggestDay.people.length} of us`
          : biggestDay.people.length ? `, with ${nameSome(biggestDay.people)}` : ""),
    },
    streak && { kind: "streak", box: boxOn(streak.to), title: `${streak.weeks} weeks in a row`, detail: `A play every week, until ${formatKey(streak.to, { month: "long" })}` },
  ]
    .filter((moment) => !!moment)
    .sort((a, b) => a.box - b.box);

  const travel = clamp(last * 0.42, 2.5, Math.max(6, MAX_PAN - moments.length * MOMENT));
  const wayTo = (boxesAway: number) => (last ? (boxesAway / last) * travel : 0);
  const camera: FilmScript["camera"] = [[0, 0], [TITLE, 0]];
  const due: FilmScript["due"] = [];
  let day: FilmScript["day"] = null;
  let returns: FilmScript["back"] = null;
  let time = TITLE;
  let at = 0;
  for (const { kind, box, title, detail } of moments) {
    const stop = Math.max(at, box - 0.5);
    time += Math.max(0.6, wayTo(stop - at));
    camera.push([time, stop]);
    const stay = kind === "day" ? 5 : kind === "back" ? 5.2 : MOMENT;
    // The one that is back stands there before anything is said of it
    const said = kind === "back" ? time + 0.8 : time;
    due.push({ box, time: kind === "back" ? time - 0.2 : time + 0.5, until: time + stay });
    say(said, time + stay, title, detail, "low");
    if (kind === "day") {
      const dayBoxes = biggestDay!.gameIds.flatMap((id) => boxOf.get(id) ?? []).slice(0, MAX_DAY);
      day = { from: time, to: time + stay, boxes: dayBoxes, people: biggestDay!.people.slice(0, MAX_PIECES).map((name, i) => pieceOf(name, biggestDay!.colors[i])) };
    }
    if (kind === "back") returns = { box, from: time, to: time + stay };
    time += stay;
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
    const { count } = review.games[0];
    say(
      time + 2.4,
      time + 6.6,
      boxes.length === review.games.length ? "Everything we played" : counted(review.games.length, "game"),
      differ ? "The bigger the box, the more plays" : count === 1 ? "Once each" : `${count} times each`
    );
    time += 6.4;
  } else time += 3.6;

  let fresh: FilmScript["fresh"] = null;
  if (newGames.length > 0) {
    const from = time + 0.2;
    const played = newGames.filter((g) => g.count > 0);
    const freshBoxes = played.flatMap((g) => boxOf.get(g.id) ?? []);
    time = from + 4 + Math.min(1.6, freshBoxes.length * 0.14);
    say(from, time, counted(newGames.length, "new game"), newGames.length === 1 ? newGames[0].name : triedOf(played.length, newGames.length));
    fresh = { from, to: time, boxes: freshBoxes };
  }

  let where: FilmScript["places"] = null;
  if (places.count > 1) {
    const from = time;
    const rows = places.top
      .map(({ name, count, gameIds }) => ({ name, count, boxes: gameIds.flatMap((id) => boxOf.get(id) ?? []) }))
      .filter((row) => row.boxes.length > 0);
    time += 8.6;
    say(from + 1, time, "Where we played", rows.length < places.count ? `The top ${rows.length} of ${places.count} places` : `${places.count} places`);
    where = { from, to: time, rows };
  }

  // The most played, then the people, all in its light
  const favourite = review.games[0];
  const met = people.top.length > 1;
  const lit = time;
  let top: FilmScript["top"] = null;
  if (favourite.count > 1) {
    say(time + 1.4, time + 5.2, favourite.name, `${review.games[1]?.count === favourite.count ? "One of the most played" : "Most played"}, ${counted(favourite.count, "time")}`);
    top = { box: boxOf.get(favourite.id)!, from: time, to: time + 5.2 };
    time += 5.2;
  } else if (met) time += 1;

  let table: FilmScript["people"] = null;
  let pair: FilmScript["pair"] = null;
  if (met) {
    const from = time;
    const rows = people.top.map((person) => ({
      name: person.name,
      plays: counted(person.count, "play"),
      detail: favouriteOf(person),
      box: boxOf.get(person.game.id)!,
      color: playerColor(person.color),
    }));
    // Everyone looks for themselves
    time += 3.4 + rows.length * 0.45;
    say(from + 0.7, time, "Around the table", `${people.count} of us played` + (people.count > rows.length ? ", these the most" : ""));
    table = { from, to: time, rows, others: people.others.slice(0, MAX_PIECES).map(playerColor) };

    const two = people.together;
    const shared = (two?.games ?? [])
      .flatMap(({ id, count }) => (boxOf.has(id) ? { box: boxOf.get(id)!, big: count > 1 } : []))
      .slice(0, MAX_SHARED);
    if (two && shared.length) {
      const start = time + 0.3;
      time = start + 5 + shared.length * 0.13;
      const { length } = two.games;
      say(start + 0.5, time, "Most played together", `${counted(two.count, "play")}, ${length > 1 ? `${length} different games` : `always ${boxes[shared[0].box].name}`}`);
      pair = {
        from: start, to: time, boxes: shared,
        people: two.names.map((name, i) => ({ name, row: people.top.findIndex((p) => p.id === two.ids[i]), color: playerColor(two.colors[i]) })),
      };
    }
  }
  const light = top || table ? { from: lit, to: time } : null;

  const end = time + (light ? 1.2 : 2);
  // A line never ends between a number and its word
  const sum = [counted(review.plays, "play"), counted(review.games.length, "game"), counted(review.days, "day")]
    .map((part) => part.replace(" ", "\u00a0"))
    .join(", ");
  say(end, Infinity, sum, `That was our ${year}`);
  return {
    year, boxes, months, camera, day, back: returns, due, captions, wall, fresh, light, top, people: table, pair, places: where, length: end + 4.8,
  };
}
