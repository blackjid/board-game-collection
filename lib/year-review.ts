/**
 * The year in review: what is worth remembering of one year, for the whole
 * collection. The rules of lib/stats.ts hold here too. Private: signed-in
 * viewers only.
 *
 * Nothing is stored: a year changes when its plays are corrected. What there is
 * too little of to be true or interesting is left out (null or empty), so a year
 * with few plays has a short page.
 */
import type { Prisma } from "@prisma/client";
import { getDisplayImage } from "./game-data";
import { dayKey } from "./play-day";
import { getPlayerLabels } from "./player-labels";
import { playerNameKey } from "./player-name";
import { isCoop } from "./play-result";
import prisma from "./prisma";

const DAY_MS = 24 * 60 * 60 * 1000;
/** "First time" and "more than last year" need a history to compare with */
const MIN_HISTORY = 10;
const PEOPLE = 8;
const PLACES = 4;
/** Plays shown one by one for each place */
const PLAYS_OF_PLACE = 24;
/** More newcomers than this only means that names were not kept before */
const MAX_NEWCOMERS = 3;
const MIN_STREAK = 3;
const MIN_COOP = 3;
const MIN_TOGETHER = 3;
const MIN_MONTHS = 4;
/** A game "is back" after this long */
const AWAY_MS = 2 * 365 * DAY_MS;
/** Games added in the collection's first days, or many at once, were owned before */
const SETUP_MS = 2 * DAY_MS;
const BULK = 10;

export interface ReviewGame {
  id: string;
  name: string;
  image: string | null;
  count: number;
}

const playSelect = {
  id: true,
  playedAt: true,
  gameId: true,
  outcome: true,
  location: true,
  savedLocation: { select: { name: true } },
  bggPlayId: true,
  players: { select: { name: true, playerId: true } },
} satisfies Prisma.GamePlaySelect;

type Play = Prisma.GamePlayGetPayload<{ select: typeof playSelect }>;

const yearOf = (date: Date) => date.getUTCFullYear();
const tracked = (play: Play) => [...new Set(play.players.flatMap((p) => p.playerId ?? []))];

/** A player's place among all: the number of their colour */
const colorOf = (id: string, labels: Map<string, string>) => Math.max(0, [...labels.keys()].indexOf(id));

function tally<T>(items: T[]): Map<T, number> {
  const counts = new Map<T, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return counts;
}

/** Highest first; equals stay in the order they came */
const ranked = <T>(items: T[]) => [...tally(items)].sort((a, b) => b[1] - a[1]);

/** The years that can be reviewed, latest first: the running one from December on */
export function reviewYears(years: number[], now = new Date()): number[] {
  const running = now.getUTCMonth() === 11 ? yearOf(now) : yearOf(now) - 1;
  return years.filter((year) => year <= running);
}

/** The day most was played. An imported entry "2 plays" is one sitting */
function biggestDay(plays: Play[], labels: Map<string, string>) {
  const days = new Map<string, Map<string, Play>>();
  for (const play of plays) {
    const day = dayKey(play.playedAt);
    const sittings = days.get(day) ?? new Map<string, Play>();
    days.set(day, sittings.set(play.bggPlayId?.replace(/-\d+$/, "") ?? play.id, play));
  }
  const [day, sittings] = [...days].reduce((best, next) => (next[1].size > best[1].size ? next : best));
  if (sittings.size < 2) return null;
  const all = [...sittings.values()];
  return {
    day,
    plays: all.length,
    /** One for each play */
    gameIds: all.map((p) => p.gameId),
    people: ranked(all.flatMap(tracked)).map(([id]) => labels.get(id) ?? "Unknown player"),
    colors: ranked(all.flatMap(tracked)).map(([id]) => colorOf(id, labels)),
  };
}

/** The most weeks in a row, Monday to Sunday, with a play. Days of the first and last play in it */
function longestStreak(plays: Play[]) {
  // January 1, 1970 was a Thursday
  const weekOf = (play: Play) => Math.floor((play.playedAt.getTime() / DAY_MS + 3) / 7);
  let best: Play[][] = [];
  let run: Play[][] = [];
  for (const play of plays) {
    const last = run.at(-1);
    const gap = last ? weekOf(play) - weekOf(last[0]) : Infinity;
    if (gap === 0) last!.push(play);
    else run = gap === 1 ? [...run, [play]] : [[play]];
    if (run.length > best.length) best = run;
  }
  if (best.length < MIN_STREAK) return null;
  return {
    weeks: best.length,
    from: dayKey(best[0][0].playedAt),
    to: dayKey(best.at(-1)!.at(-1)!.playedAt),
  };
}

/** Where the year was played, one place for all ways to write it. For the film */
function placesOf(plays: Play[]) {
  const places = new Map<string, { name: string; count: number; gameIds: string[] }>();
  for (const play of plays) {
    const name = (play.savedLocation?.name ?? play.location)?.trim();
    if (!name) continue;
    const place = places.get(name.toLowerCase()) ?? { name, count: 0, gameIds: [] };
    places.set(name.toLowerCase(), place);
    place.count++;
    if (place.gameIds.length < PLAYS_OF_PLACE) place.gameIds.push(play.gameId);
  }
  return { count: places.size, top: [...places.values()].sort((a, b) => b.count - a.count).slice(0, PLACES) };
}

/** The game that came back after the longest time */
function backOnTheTable(plays: Play[], before: Play[]) {
  const last = new Map(before.map((p) => [p.gameId, p.playedAt]));
  let best: { gameId: string; since: number; away: number } | null = null;
  const seen = new Set<string>();
  for (const { gameId, playedAt } of plays) {
    if (seen.has(gameId)) continue;
    seen.add(gameId);
    const previous = last.get(gameId);
    const away = previous ? playedAt.getTime() - previous.getTime() : 0;
    if (away >= AWAY_MS && away > (best?.away ?? 0)) best = { gameId, since: yearOf(previous!), away };
  }
  return best && { gameId: best.gameId, since: best.since };
}

function peopleOf(plays: Play[], before: Play[], labels: Map<string, string>) {
  const label = (id: string) => labels.get(id) ?? "Unknown player";
  const present = ranked(plays.flatMap(tracked));

  const pairs = ranked(
    plays.flatMap((play) => {
      const ids = tracked(play).sort();
      return ids.flatMap((a, i) => ids.slice(i + 1).map((b) => `${a} ${b}`));
    })
  );
  // Two who are the only ones say nothing
  const together =
    present.length > 2 && pairs[0][1] >= MIN_TOGETHER && pairs[0][1] !== pairs[1]?.[1]
      ? { ids: pairs[0][0].split(" "), names: pairs[0][0].split(" ").map(label), count: pairs[0][1] }
      : null;
  const shared = together && plays.filter((p) => together.ids.every((id) => tracked(p).includes(id)));

  const known = new Set(before.flatMap((p) => p.players.map((r) => r.playerId ?? playerNameKey(r.name))));
  const newcomers = present
    .map(([id]) => id)
    .filter((id) => !known.has(id) && !known.has(playerNameKey(label(id))));

  return {
    count: present.length,
    /** The colours of those who are not in `top` */
    others: present.slice(PEOPLE).map(([id]) => colorOf(id, labels)),
    top: present.slice(0, PEOPLE).map(([id, count]) => {
      const games = ranked(plays.filter((p) => tracked(p).includes(id)).map((p) => p.gameId));
      return {
        id,
        name: label(id),
        color: colorOf(id, labels),
        count,
        gameId: games[0][0],
        /** How many different ones */
        games: games.length,
        // Named only if played again, and nothing else as often
        times: games[0][1] > 1 && games[0][1] !== games[1]?.[1] ? games[0][1] : null,
      };
    }),
    /** With the games they played, the most played first */
    together: together && { ...together, colors: together.ids.map((id) => colorOf(id, labels)), games: ranked(shared!.map((p) => p.gameId)).map(([id, count]) => ({ id, count })) },
    newcomers:
      before.length >= MIN_HISTORY && newcomers.length <= MAX_NEWCOMERS ? newcomers.map(label) : [],
  };
}

/**
 * Base games that came into the collection in the year: by their date, else by
 * the day they were added, unless that was when the collection was set up.
 */
async function newInCollection(year: number, plays: Play[]) {
  const primary = await prisma.collection.findFirst({
    where: { isPrimary: true },
    select: {
      createdAt: true,
      games: {
        select: {
          gameId: true,
          addedAt: true,
          acquisitionDate: true,
          removedAt: true,
          contributorId: true,
          game: { select: { isExpansion: true } },
        },
      },
    },
  });
  if (!primary) return [];
  const addedOn = tally(primary.games.filter((g) => !g.acquisitionDate).map((g) => dayKey(g.addedAt)));
  const cameOn = (link: (typeof primary.games)[number]) => {
    if (link.acquisitionDate) return link.acquisitionDate;
    const settingUp = link.addedAt.getTime() < primary.createdAt.getTime() + SETUP_MS;
    return settingUp || addedOn.get(dayKey(link.addedAt))! >= BULK ? null : link.addedAt;
  };
  const played = tally(plays.map((p) => p.gameId));

  return primary.games
    .filter((link) => !link.removedAt && !link.contributorId && !link.game.isExpansion)
    .flatMap((link) => {
      const date = cameOn(link);
      return date && yearOf(date) === year ? [{ id: link.gameId, count: played.get(link.gameId) ?? 0, date }] : [];
    })
    .sort((a, b) => b.count - a.count || a.date.getTime() - b.date.getTime())
    .map(({ id, count }) => ({ id, count }));
}

/** Lists made in the year. Those of the setup, such as "Top 10 played", nobody made */
async function newLists(year: number) {
  const primary = await prisma.collection.findFirst({ where: { isPrimary: true }, select: { createdAt: true } });
  const from = Math.max(Date.UTC(year, 0), (primary?.createdAt.getTime() ?? 0) + SETUP_MS);
  return prisma.collection.findMany({
    where: {
      isPrimary: false,
      isWishlist: false,
      slug: { not: null },
      createdAt: { gte: new Date(from), lt: new Date(Date.UTC(year + 1, 0)) },
    },
    select: { name: true, slug: true },
    orderBy: { createdAt: "asc" },
  });
}

async function review(year: number, all: Play[]) {
  const plays = all.filter((p) => yearOf(p.playedAt) === year);
  const before = all.filter((p) => yearOf(p.playedAt) < year);
  const lastYear = before.filter((p) => yearOf(p.playedAt) === year - 1).length;

  const [labels, fresh, lists] = await Promise.all([
    getPlayerLabels(),
    newInCollection(year, all.filter((p) => yearOf(p.playedAt) <= year)),
    newLists(year),
  ]);

  const counts = ranked(plays.map((p) => p.gameId));
  const back = backOnTheTable(plays, before);
  const people = peopleOf(plays, before, labels);
  const coop = plays.filter((p) => isCoop(p.outcome));

  const rows = await prisma.game.findMany({
    where: { id: { in: [...new Set([...counts.map(([id]) => id), ...fresh.map((g) => g.id)])] } },
    select: { id: true, name: true, image: true, thumbnail: true, selectedThumbnail: true },
  });
  const byId = new Map(rows.map((game) => [game.id, { id: game.id, name: game.name, image: getDisplayImage(game) }]));
  const game = (id: string, count: number): ReviewGame => ({ ...byId.get(id)!, count });

  const firstDays = new Map<string, string>();
  for (const play of plays) if (!firstDays.has(play.gameId)) firstDays.set(play.gameId, dayKey(play.playedAt));

  const months = Array.from({ length: 12 }, (_, month) => {
    const top = ranked(plays.filter((p) => p.playedAt.getUTCMonth() === month).map((p) => p.gameId))[0];
    return top ? { month, game: game(...top) } : null;
  }).filter((m) => m !== null);

  return {
    year,
    plays: plays.length,
    days: new Set(plays.map((p) => dayKey(p.playedAt))).size,
    /** How many plays more than the year before; null if not more, or nothing to compare with */
    more: lastYear >= MIN_HISTORY && plays.length > lastYear ? plays.length - lastYear : null,
    /** Most played first */
    games: counts.map(([id, count]) => game(id, count)),
    /** The ids of `games` in the order they were first played */
    order: [...firstDays.keys()],
    /** The day each game of `order` was first played */
    firstDays: [...firstDays.values()],
    monthPlays: Array.from({ length: 12 }, (_, m) => plays.filter((p) => p.playedAt.getUTCMonth() === m).length),
    places: placesOf(plays),
    months: months.length >= MIN_MONTHS ? months : [],
    biggestDay: biggestDay(plays, labels),
    streak: longestStreak(plays),
    back: back && { game: byId.get(back.gameId)!, since: back.since },
    wonTogether:
      coop.length >= MIN_COOP
        ? { won: coop.filter((p) => p.outcome === "coop_won").length, plays: coop.length }
        : null,
    people: {
      ...people,
      top: people.top.map(({ gameId, times, ...person }) => ({ ...person, times, game: byId.get(gameId)! })),
    },
    newGames: fresh.map(({ id, count }) => game(id, count)),
    newLists: lists.map(({ name, slug }) => ({ name, href: `/lists/${slug}` })),
  };
}

/** @param year shown; the latest year that can be reviewed if it cannot */
export async function getYearReview(year?: number, now = new Date()) {
  const plays = await prisma.gamePlay.findMany({
    select: playSelect,
    orderBy: [{ playedAt: "asc" }, { id: "asc" }],
  });
  const years = reviewYears(
    [...new Set(plays.map((p) => yearOf(p.playedAt)))].sort((a, b) => b - a),
    now
  );
  const shown = year && years.includes(year) ? year : years[0];
  return { years, review: shown === undefined ? null : await review(shown, plays) };
}

export type YearReview = NonNullable<Awaited<ReturnType<typeof getYearReview>>["review"]>;
