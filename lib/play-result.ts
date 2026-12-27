// Scores, result types and who won. Pure: used by the play form and the server.

/** `null` is a competitive play */
export type PlayOutcome = "coop_won" | "coop_lost" | "team" | null;

export const OUTCOMES = ["coop_won", "coop_lost", "team"] as const;
export const MAX_SCORE = 1_000_000_000;
export const MAX_TEAM_LENGTH = 20;

export const isCoop = (outcome: string | null) => outcome === "coop_won" || outcome === "coop_lost";

export const outcomeLabel = (outcome: string | null) =>
  outcome === "coop_won" ? "Co-op won" : outcome === "coop_lost" ? "Co-op lost" : null;

/**
 * The winners a result type allows: co-op is all or nobody, and a team wins as
 * a whole if any of its members is marked.
 */
export function applyOutcome<T extends { isWinner: boolean; team?: string | null }>(
  outcome: string | null,
  players: T[]
): T[] {
  if (isCoop(outcome)) {
    return players.map((p) => ({ ...p, isWinner: outcome === "coop_won" }));
  }
  if (outcome !== "team") return players;
  const winning = new Set(players.filter((p) => p.isWinner && p.team).map((p) => p.team));
  return players.map((p) => (p.team && winning.has(p.team) ? { ...p, isWinner: true } : p));
}

/** The number typed in a score field: `null` if empty, `NaN` if not a number */
export function parseScore(text: string): number | null {
  const value = text.trim().replace(",", ".");
  if (!value) return null;
  const score = /^-?(\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : NaN;
  return Math.abs(score) <= MAX_SCORE ? score : NaN;
}

/**
 * The ids of the players the scores make winners: the best score, ties
 * included. With teams, the team with the best average and all its members.
 * `null` if fewer than two players (or teams) have a score.
 */
export function suggestWinners(
  players: { id: string; score: number | null; team?: string | null }[],
  { lowestWins = false, teams = false } = {}
): Set<string> | null {
  const sides = new Map<string, number[]>();
  const sideOf = (p: (typeof players)[number]) => (teams && p.team ? `team:${p.team}` : p.id);
  for (const player of players) {
    if (player.score === null || Number.isNaN(player.score)) continue;
    const side = sideOf(player);
    sides.set(side, [...(sides.get(side) ?? []), player.score]);
  }
  if (sides.size < 2) return null;

  const sign = lowestWins ? -1 : 1;
  const totals = [...sides].map(
    ([side, scores]) => [side, (sign * scores.reduce((a, b) => a + b, 0)) / scores.length] as const
  );
  const best = Math.max(...totals.map(([, total]) => total));
  const winners = new Set(totals.filter(([, total]) => total === best).map(([side]) => side));
  return new Set(players.filter((p) => winners.has(sideOf(p))).map((p) => p.id));
}
