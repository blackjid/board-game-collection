import prisma from "./prisma";

export interface PlaySummary {
  count: number;
  lastPlayed: string;
}

/**
 * Times each game was played and when last, a play with it as an expansion
 * included; of all games, or of these. Private: load it for signed-in viewers only.
 */
export async function getPlaySummaries(gameIds?: string[]): Promise<Map<string, PlaySummary>> {
  const where = gameIds && { gameId: { in: gameIds } };
  const [plays, asExpansion] = await Promise.all([
    prisma.gamePlay.groupBy({ by: ["gameId"], where, _count: { _all: true }, _max: { playedAt: true } }),
    prisma.gamePlayExpansion.findMany({
      where,
      select: { gameId: true, play: { select: { playedAt: true } } },
    }),
  ]);
  const summaries = new Map<string, PlaySummary>();
  const add = (gameId: string, count: number, playedAt: Date) => {
    const known = summaries.get(gameId);
    const last = playedAt.toISOString();
    summaries.set(gameId, {
      count: count + (known?.count ?? 0),
      lastPlayed: known && known.lastPlayed > last ? known.lastPlayed : last,
    });
  };
  plays.forEach((p) => add(p.gameId, p._count._all, p._max.playedAt!));
  asExpansion.forEach((e) => add(e.gameId, 1, e.play.playedAt));
  return summaries;
}

/**
 * The games with when each was last played, for the picker. Unchanged while
 * nothing has been logged: everything would be "never played". Private.
 */
export async function withLastPlayed<G extends { id: string }>(
  games: G[]
): Promise<(G & { lastPlayed?: string | null })[]> {
  const summaries = await getPlaySummaries();
  if (summaries.size === 0) return games;
  return games.map((game) => ({ ...game, lastPlayed: summaries.get(game.id)?.lastPlayed ?? null }));
}
