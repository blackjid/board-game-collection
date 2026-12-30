import prisma from "./prisma";
import { dayKey } from "./play-day";
import { getPlayerLabels } from "./player-labels";
import { isCoop } from "./play-result";
import { playsWhere, type PlayFilters } from "./plays";
import type { PlayFilterOptions, PlaySummary } from "@/types/play";

/**
 * What the plays page says about all matching plays, not only the loaded ones:
 * the days that have plays, who won how often, and who won most each month.
 */
export async function getPlaySummary(filters: PlayFilters = {}): Promise<PlaySummary> {
  const where = playsWhere(filters);
  const [rows, won, labels] = await Promise.all([
    // Counted by the database; a row per time and game, not per play
    prisma.gamePlay.groupBy({
      by: ["playedAt", "gameId"],
      where,
      _count: { _all: true },
      _max: { id: true },
      orderBy: [{ playedAt: "desc" }, { gameId: "asc" }],
    }),
    prisma.gamePlayPlayer.findMany({
      where: { isWinner: true, playerId: { not: null }, play: where },
      select: { playerId: true, playId: true, play: { select: { playedAt: true, outcome: true } } },
    }),
    getPlayerLabels(),
  ]);

  // The first play of a day in the list's order (time, then id) gives its cover
  rows.sort(
    (a, b) => b.playedAt.getTime() - a.playedAt.getTime() || (b._max.id! > a._max.id! ? 1 : -1)
  );
  const days = new Map<string, { count: number; gameId: string }>();
  for (const row of rows) {
    const key = dayKey(row.playedAt);
    const day = days.get(key);
    if (day) day.count += row._count._all;
    else days.set(key, { count: row._count._all, gameId: row.gameId });
  }
  const games = await prisma.game.findMany({
    where: { id: { in: [...new Set([...days.values()].map((day) => day.gameId))] } },
    select: { id: true, name: true, thumbnail: true },
  });
  const byId = new Map(games.map((game) => [game.id, game]));

  const wins = new Map<string, Set<string>>();
  const months = new Map<string, Map<string, Set<string>>>();
  const add = (map: Map<string, Set<string>>, playerId: string, playId: string) => {
    const plays = map.get(playerId);
    if (plays) plays.add(playId);
    else map.set(playerId, new Set([playId]));
  };
  for (const { playerId, playId, play } of won) {
    add(wins, playerId!, playId);
    // Co-op wins never rank players against each other
    if (isCoop(play.outcome)) continue;
    const month = dayKey(play.playedAt).slice(0, 7);
    if (!months.has(month)) months.set(month, new Map());
    add(months.get(month)!, playerId!, playId);
  }

  const leaders: PlaySummary["leaders"] = {};
  for (const [month, players] of months) {
    const [first, second] = [...players].sort((a, b) => b[1].size - a[1].size);
    // A tie names nobody
    if (second && second[1].size === first[1].size) continue;
    leaders[month] = { name: labels.get(first[0]) ?? "Unknown player", wins: first[1].size };
  }

  // Labels come oldest player first, so a filter does not change anyone's colour
  const order = [...labels.keys()];
  return {
    days: Object.fromEntries(
      [...days].map(([key, { count, gameId }]) => [key, { count, game: byId.get(gameId)! }])
    ),
    winners: [...wins]
      .map(([id, plays]) => ({
        id,
        name: labels.get(id) ?? "Unknown player",
        wins: plays.size,
        color: order.indexOf(id),
      }))
      .sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name)),
    leaders,
  };
}

/** The games and tracked players that have plays */
export async function getPlayFilterOptions(): Promise<PlayFilterOptions> {
  const [games, players, labels] = await Promise.all([
    prisma.game.findMany({
      where: { plays: { some: {} } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.player.findMany({ where: { gamePlays: { some: {} } }, select: { id: true } }),
    getPlayerLabels(),
  ]);
  return {
    games,
    players: players
      .map(({ id }) => ({ id, name: labels.get(id) ?? "Unknown player" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
