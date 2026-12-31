import prisma from "./prisma";
import type { PlayMilestone } from "@/types/play";

interface Scored {
  id: string;
  outcome: string | null;
  players: { score: number | null; isWinner: boolean }[];
}

/**
 * The play that holds the best score of a game, given all its plays, oldest
 * first; null if there is none to speak of. Whether high or low is good is not
 * stored: it is what the winners had. Co-op and team scores are another scale.
 */
export function bestScorePlay(plays: Scored[]): string | null {
  const scored = plays
    .filter((play) => play.outcome === null)
    .map(({ id, players }) => ({ id, players: players.filter((p) => p.score !== null) }))
    .filter(({ players }) => players.length > 0);
  // The only scores there are would always be the best
  if (scored.length < 2) return null;

  let highWins = 0;
  for (const { players } of scored) {
    const scores = players.map((p) => p.score!);
    const [low, high] = [Math.min(...scores), Math.max(...scores)];
    if (low === high) continue;
    const won = players.filter((p) => p.isWinner).map((p) => p.score!);
    if (won.length === 0) continue;
    if (won.every((score) => score === high)) highWins++;
    else if (won.every((score) => score === low)) highWins--;
  }
  if (highWins === 0) return null;

  const sign = Math.sign(highWins);
  let best: { id: string; score: number } | null = null;
  for (const { id, players } of scored) {
    const score = Math.max(...players.map((p) => sign * p.score!));
    // Who only equals it later did not beat it
    if (!best || score > best.score) best = { id, score };
  }
  return best!.id;
}

/** What is special about plays of these games, by play id, over all their plays */
export async function getMilestones(gameIds: string[]): Promise<Map<string, PlayMilestone[]>> {
  const milestones = new Map<string, PlayMilestone[]>();
  if (gameIds.length === 0) return milestones;

  const plays = await prisma.gamePlay.findMany({
    where: { gameId: { in: [...new Set(gameIds)] } },
    select: {
      id: true,
      gameId: true,
      outcome: true,
      players: { select: { score: true, isWinner: true } },
    },
    orderBy: [{ playedAt: "asc" }, { id: "asc" }],
  });
  const byGame = new Map<string, typeof plays>();
  for (const play of plays) {
    const its = byGame.get(play.gameId);
    if (its) its.push(play);
    else byGame.set(play.gameId, [play]);
  }
  for (const its of byGame.values()) {
    milestones.set(its[0].id, ["first"]);
    const best = bestScorePlay(its);
    if (best) milestones.set(best, [...(milestones.get(best) ?? []), "best"]);
  }
  return milestones;
}
