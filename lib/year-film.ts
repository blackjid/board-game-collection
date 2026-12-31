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
const MOMENT = 3.5;
/** Longest way along the shelf */
const MAX_PAN = 24;
const MAX_DAY = 12;
const MAX_SHARED = 16;
/** More names than this are not read */
const MAX_NAMES = 12;
/** From one person to the next */
const PERSON = 0.7;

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
  /** Who was there, a little later */
  names?: string;
}

export interface FilmScript {
  year: number;
  /** In the order they come to the shelf */
  boxes: FilmBox[];
  months: { month: number; name: string; plays: number; before: number }[];
  /** Time and the box the camera is at, both only ever growing */
  camera: [time: number, box: number][];
  /** The biggest day: a box for each play */
  day: { from: number; to: number; boxes: number[] } | null;
  /** The game that came back after years */
  back: { box: number; from: number; to: number } | null;
  /** Boxes that must be on the shelf by a time; later ones wait `until` the moment is over */
  due: { box: number; time: number; until: number }[];
  captions: Caption[];
  /** The boxes leave the long shelf for the wall */
  wall: number;
  /** The new games step forward from the wall */
  fresh: { from: number; to: number; boxes: number[] } | null;
  /** The most played game, in front and in its own light */
  top: { box: number; from: number; to: number } | null;
  places: {
    from: number;
    to: number;
    rows: { name: string; count: number; boxes: number[] }[];
  } | null;
  /** A shelf for each person, filled `at` a time, those who played most last */
  people: {
    from: number;
    to: number;
    rows: { name: string; plays: string; boxes: number[]; at: number }[];
  } | null;
  /**
   * The two who played together most: from their two shelves the games they
   * shared come together, `big` ones played more than once. A row of -1 has no shelf
   */
  pair: {
    from: number;
    to: number;
    boxes: { box: number; big: boolean }[];
    rows: number[];
  } | null;
  length: number;
}

/** "Ann (2)" only where another Ann is named too; a name never breaks over two lines */
function plainNames(names: string[]) {
  const bare = names.map((name) => name.replace(/ \(\d+\)$/, ""));
  return bare.map((name, i) => (bare.indexOf(name) === bare.lastIndexOf(name) ? name : names[i]).replaceAll(" ", "\u00a0"));
}

const allNames = (names: string[]) =>
  names.length > MAX_NAMES
    ? `${names.slice(0, MAX_NAMES - 2).join(", ")} and ${names.length - MAX_NAMES + 2} more`
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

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
  const say = (from: number, to: number, title: string, detail: string, at: Caption["at"] = "top", names?: string) =>
    captions.push({ at, from, to, title, detail, names });

  // Along the shelf, stopping at the moments in the order they happened
  const moments = [
    back && { kind: "back", box: boxOf.get(back.game.id)!, title: `${back.game.name} is back`, detail: `First play since ${back.since}` },
    biggestDay && {
      kind: "day",
      box: boxOn(biggestDay.day),
      title: `${biggestDay.plays} plays in one day`,
      detail:
        formatKey(biggestDay.day, { weekday: "long", month: "long", day: "numeric" }) +
        (biggestDay.people.length && biggestDay.people.length <= 3 ? `, with ${nameSome(biggestDay.people)}` : ""),
      names: biggestDay.people.length > 3 ? allNames(plainNames(biggestDay.people)) : undefined,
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
  for (const { kind, box, title, detail, names } of moments) {
    const stop = Math.max(at, box - 0.5);
    time += Math.max(0.6, wayTo(stop - at));
    camera.push([time, stop]);
    const stay = kind === "day" ? 5 : MOMENT;
    due.push({ box, time: kind === "back" ? time - 0.2 : time + 0.5, until: time + stay });
    say(time, time + stay, title, detail, "low", names);
    if (kind === "day") {
      const dayBoxes = biggestDay!.gameIds.flatMap((id) => boxOf.get(id) ?? []).slice(0, MAX_DAY);
      day = { from: time, to: time + stay, boxes: dayBoxes };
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
      time + 1.8,
      time + 5.8,
      boxes.length === review.games.length ? "Everything we played" : counted(review.games.length, "game"),
      differ ? "The bigger the box, the more plays" : count === 1 ? "Once each" : `${count} times each`
    );
    time += 5.6;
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

  const favourite = review.games[0];
  let top: FilmScript["top"] = null;
  if (favourite.count > 1) {
    top = { box: boxOf.get(favourite.id)!, from: time, to: time + 4.6 };
    say(time + 1.2, top.to, favourite.name, `${review.games[1]?.count === favourite.count ? "One of the most played" : "Most played"}, ${counted(favourite.count, "time")}`);
    time = top.to;
  }

  // Below the wall: a shelf for each place, then one for each person
  let where: FilmScript["places"] = null;
  if (places.count > 1) {
    const from = time;
    const rows = places.top
      .map(({ name, count, gameIds }) => ({ name, count, boxes: gameIds.flatMap((id) => boxOf.get(id) ?? []) }))
      .filter((row) => row.boxes.length > 0);
    time += 7.4;
    say(from + 1, time, "Where we played", rows.length < places.count ? `The top ${rows.length} of ${places.count} places` : `${places.count} places`);
    where = { from, to: time, rows };
  }

  let shelves: FilmScript["people"] = null;
  let pair: FilmScript["pair"] = null;
  if (people.top.length > 1) {
    const from = time;
    const last = people.top.length - 1;
    const names = plainNames(people.top.map((p) => p.name));
    const rows = people.top.toReversed().map((person, i) => ({
      name: names[last - i],
      plays: counted(person.count, "play"),
      boxes: person.gameIds.flatMap((id) => boxOf.get(id) ?? []),
      at: from + 1.3 + i * PERSON,
    }));
    time = rows[last].at + 2.6;
    say(from + 0.7, time, "Who played", `${people.count} of us` + (people.count > rows.length ? ", these the most" : ""));
    shelves = { from, to: time, rows };

    const two = people.together;
    const shared = (two?.games ?? [])
      .flatMap(({ id, count }) => (boxOf.has(id) ? { box: boxOf.get(id)!, big: count > 1 } : []))
      .slice(0, MAX_SHARED);
    if (two && shared.length) {
      const from = time;
      time += 5.8 + shared.length * 0.1;
      const { length } = two.games;
      say(from + 0.6, time, plainNames(two.names).join(" and "), `${counted(two.count, "play")} together, ${length > 1 ? `${length} games` : `always ${boxes[shared[0].box].name}`}`);
      pair = {
        from, to: time, boxes: shared,
        rows: two.ids.map((id) => {
          const place = people.top.findIndex((p) => p.id === id);
          return place < 0 ? -1 : last - place;
        }),
      };
    }
  }

  const end = time + (where || shelves ? 2.1 : top ? 1.4 : 2);
  // A line never ends between a number and its word
  const sum = [counted(review.plays, "play"), counted(review.games.length, "game"), counted(review.days, "day")]
    .map((part) => part.replace(" ", "\u00a0"))
    .join(", ");
  say(end, Infinity, sum, `That was our ${year}`);
  return {
    year, boxes, months, camera, day, back: returns, due, captions, wall, fresh, top, places: where, people: shelves, pair, length: end + 4.8,
  };
}
