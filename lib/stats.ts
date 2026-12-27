/**
 * Play statistics.
 *
 * Rules that hold everywhere here:
 * - A play counts once, however many player rows it has.
 * - Tracked players are grouped by id, never by name. Guests are only stored
 *   names, so they are counted but never grouped or ranked.
 * - Wins and win rates only look at plays with a result: a winner marked, or a
 *   co-op loss.
 * - Co-op plays count in a player's own wins and rate, never in rankings between
 *   players (most wins, a game's winners, tie-breaks).
 * - Dates are read in UTC. The play dialogs save noon of the chosen day in the
 *   browser's time zone, so the UTC date is that day from UTC-11 to UTC+12.
 *
 * A family logs few plays, so one light query per page is read and tallied here.
 */
import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { homeGamesWhere } from "./games";
import { getPlayerLabels } from "./player-labels";
import { isCoop } from "./play-result";
import { getDisplayImage } from "./game-data";

/** Fewer plays with a winner than this say nothing about a win rate */
export const MIN_DECIDED_FOR_RATE = 5;

const TOP = 10;
const RECENT = 5;
/** Columns of the all-time chart: a mistyped year (0026) must not draw thousands */
const MAX_YEARS = 20;

export interface Ranked {
  id: string;
  name: string;
  count: number;
}

export interface PlayerTally {
  id: string;
  name: string;
  plays: number;
  decided: number; // plays with a result
  wins: number;
}

const playSelect = {
  id: true,
  playedAt: true,
  gameId: true,
  location: true,
  outcome: true,
  game: { select: { name: true } },
  savedLocation: { select: { name: true } },
  players: { select: { name: true, playerId: true, isWinner: true } },
} satisfies Prisma.GamePlaySelect;

type Play = Prisma.GamePlayGetPayload<{ select: typeof playSelect }>;

/** Newest first */
function findPlays(where?: Prisma.GamePlayWhereInput): Promise<Play[]> {
  return prisma.gamePlay.findMany({
    where,
    select: playSelect,
    orderBy: [{ playedAt: "desc" }, { id: "desc" }],
  });
}

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** The tracked players of a play, once each, with whether they won */
function trackedPlayers(play: Play): Map<string, boolean> {
  const players = new Map<string, boolean>();
  for (const { playerId, isWinner } of play.players) {
    if (playerId) players.set(playerId, isWinner || !!players.get(playerId));
  }
  return players;
}

const hasWinner = (play: Play) => play.players.some((p) => p.isWinner);
const hasResult = (play: Play) => play.outcome === "coop_lost" || hasWinner(play);
const competitive = (plays: Play[]) => plays.filter((p) => !isCoop(p.outcome));

const byCount = (a: Ranked, b: Ranked) => b.count - a.count || a.name.localeCompare(b.name);

function rank<T>(items: T[], entry: (item: T) => { id: string; name: string } | null): Ranked[] {
  const ranked = new Map<string, Ranked>();
  for (const item of items) {
    const found = entry(item);
    if (!found) continue;
    const current = ranked.get(found.id);
    if (current) current.count++;
    else ranked.set(found.id, { ...found, count: 1 });
  }
  return [...ranked.values()].sort(byCount);
}

const rankGames = (plays: Play[]) =>
  rank(plays, (p) => ({ id: p.gameId, name: p.game.name }));

/** Covers of the listed games only, by id */
async function coversOf(ids: string[]): Promise<Map<string, string | null>> {
  const games = await prisma.game.findMany({
    where: { id: { in: ids } },
    select: { id: true, image: true, thumbnail: true, selectedThumbnail: true },
  });
  return new Map(games.map((game) => [game.id, getDisplayImage(game)]));
}

/** By plays, then competitive wins */
function tallyPlayers(plays: Play[], labels: Map<string, string>): PlayerTally[] {
  const tallies = new Map<string, PlayerTally>();
  const coopWins = new Map<string, number>();
  for (const play of plays) {
    const decided = hasResult(play);
    for (const [id, won] of trackedPlayers(play)) {
      let tally = tallies.get(id);
      if (!tally) {
        tally = { id, name: labels.get(id) ?? "Unknown player", plays: 0, decided: 0, wins: 0 };
        tallies.set(id, tally);
      }
      tally.plays++;
      if (decided) tally.decided++;
      if (won) tally.wins++;
      if (won && isCoop(play.outcome)) coopWins.set(id, (coopWins.get(id) ?? 0) + 1);
    }
  }
  const beaten = (t: PlayerTally) => t.wins - (coopWins.get(t.id) ?? 0);
  return [...tallies.values()].sort(
    (a, b) => b.plays - a.plays || beaten(b) - beaten(a) || a.name.localeCompare(b.name)
  );
}

/** The largest h such that h games have been played at least h times each */
export function hIndex(playCounts: number[]): number {
  const sorted = [...playCounts].sort((a, b) => b - a);
  let h = 0;
  while (h < sorted.length && sorted[h] > h) h++;
  return h;
}

/** Base games on the home page that have no play */
async function neverPlayedGames(): Promise<{ id: string; name: string }[]> {
  const home = await homeGamesWhere();
  if (!home) return [];
  const rows = await prisma.collectionGame.findMany({
    where: { AND: [home, { game: { isExpansion: false, plays: { none: {} } } }] },
    select: { game: { select: { id: true, name: true } } },
    orderBy: { game: { name: "asc" } },
  });
  return rows.map((row) => row.game);
}

/** The stretch of time shown: one year, or all of them */
export type Period = number | "all";

async function recapOf(plays: Play[], year: Period, labels: Map<string, string>) {
  const scoped = year === "all" ? plays : plays.filter((p) => p.playedAt.getUTCFullYear() === year);
  const playedBefore = new Set(
    year === "all"
      ? []
      : plays.filter((p) => p.playedAt.getUTCFullYear() < year).map((p) => p.gameId)
  );
  const games = rankGames(scoped);
  const players = tallyPlayers(scoped, labels);
  const mostPlays = players[0]?.plays ?? 0;
  const ranked = tallyPlayers(competitive(scoped), labels);
  const mostWins = Math.max(0, ...ranked.map((p) => p.wins));

  // Plays per month of the year, or per year up to the latest (gaps included)
  const oldest = plays[plays.length - 1].playedAt.getUTCFullYear();
  const latest = plays[0].playedAt.getUTCFullYear();
  const first = Math.max(oldest, latest - MAX_YEARS + 1);
  const timeline = Array.from({ length: year === "all" ? latest - first + 1 : 12 }, () => 0);
  for (const { playedAt } of scoped) {
    const i = year === "all" ? playedAt.getUTCFullYear() - first : playedAt.getUTCMonth();
    if (i >= 0) timeline[i]++;
  }

  // One entry per place, ignoring case
  const locations = rank(scoped, (play) => {
    const name = (play.savedLocation?.name ?? play.location)?.trim();
    return name ? { id: name.toLowerCase(), name } : null;
  });

  const top = games.slice(0, TOP);
  const covers = await coversOf(top.map((g) => g.id));

  return {
    year,
    plays: scoped.length,
    games: games.length,
    newGames: games.filter((g) => !playedBefore.has(g.id)).length,
    days: new Set(scoped.map((p) => dayOf(p.playedAt))).size,
    decided: competitive(scoped).filter(hasWinner).length,
    topGames: games.filter((g) => g.count === games[0].count),
    mostActive: players.filter((p) => p.plays === mostPlays),
    mostWins: mostWins ? ranked.filter((p) => p.wins === mostWins) : [],
    firstYear: first,
    olderYears: oldest < first,
    timeline,
    mostPlayed: top.map((g) => ({ ...g, image: covers.get(g.id) ?? null })),
    players,
    guestPlays: scoped.filter((p) => p.players.some((r) => !r.playerId)).length,
    locations,
    noLocation: scoped.length - locations.reduce((sum, l) => sum + l.count, 0),
  };
}

/** @param year shown; the latest year with plays if it has none */
export async function getStats(year?: Period) {
  const [plays, labels, neverPlayed] = await Promise.all([
    findPlays(),
    getPlayerLabels(),
    neverPlayedGames(),
  ]);

  const years = [...new Set(plays.map((p) => p.playedAt.getUTCFullYear()))].sort((a, b) => b - a);
  const shown = year === "all" || (year && years.includes(year)) ? year : years[0];

  return {
    // Over all plays, whichever year is shown
    hIndex: hIndex(rankGames(plays).map((g) => g.count)),
    neverPlayed,
    years,
    recap: years.length ? await recapOf(plays, shown, labels) : null,
  };
}

export type Stats = Awaited<ReturnType<typeof getStats>>;

/** Null if there is no such player */
export async function getPlayerStats(playerId: string) {
  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true } });
  if (!player) return null;

  const [plays, labels] = await Promise.all([
    findPlays({ players: { some: { playerId } } }),
    getPlayerLabels(),
  ]);
  const tallies = tallyPlayers(plays, labels);
  const own = tallies.find((t) => t.id === playerId);
  const won = plays.filter((p) => trackedPlayers(p).get(playerId));
  const favourites = rankGames(plays).slice(0, RECENT);
  const recent = plays.slice(0, RECENT);
  const covers = await coversOf([...favourites.map((g) => g.id), ...recent.map((p) => p.gameId)]);

  return {
    name: labels.get(playerId)!,
    plays: plays.length,
    decided: own?.decided ?? 0,
    wins: own?.wins ?? 0,
    lastPlayed: plays[0]?.playedAt ?? null,
    favouriteGames: favourites.map((game) => ({
      ...game,
      image: covers.get(game.id) ?? null,
      wins: won.filter((p) => p.gameId === game.id).length,
    })),
    partners: tallies
      .filter((t) => t.id !== playerId)
      .slice(0, RECENT)
      .map((t) => ({ id: t.id, name: t.name, count: t.plays })),
    recentPlays: recent.map((play) => ({
      id: play.id,
      gameId: play.gameId,
      gameName: play.game.name,
      image: covers.get(play.gameId) ?? null,
      playedAt: play.playedAt,
      won: !!trackedPlayers(play).get(playerId),
      outcome: play.outcome,
      winners: [
        ...new Set(
          play.players
            .filter((p) => p.isWinner)
            // By id, so a repeated row is one winner and namesakes are two
            .map((p) => p.playerId ?? `guest:${p.name}`)
        ),
      ].map((key) => labels.get(key) ?? `${key.slice("guest:".length)} (guest)`),
    })),
  };
}

export type PlayerStats = NonNullable<Awaited<ReturnType<typeof getPlayerStats>>>;

export async function getGameStats(gameId: string) {
  const [plays, labels] = await Promise.all([findPlays({ gameId }), getPlayerLabels()]);

  const versus = competitive(plays);

  return {
    plays: plays.length,
    lastPlayed: plays[0]?.playedAt ?? null,
    coopWon: plays.filter((p) => p.outcome === "coop_won").length,
    coopLost: plays.filter((p) => p.outcome === "coop_lost").length,
    decided: versus.filter(hasWinner).length,
    winners: tallyPlayers(versus, labels)
      .filter((t) => t.wins > 0)
      .map((t) => ({ id: t.id, name: t.name, count: t.wins }))
      .sort(byCount),
    // Guests who won are only names: counted together, never told apart
    guestWins: versus.filter((p) => p.players.some((r) => r.isWinner && !r.playerId)).length,
  };
}

export type GameStats = Awaited<ReturnType<typeof getGameStats>>;
