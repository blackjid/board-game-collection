/**
 * BGG's "suggested number of players" poll, stored as a JSON string in
 * Game.playerCountPoll: one [players, best, recommended, notRecommended] row
 * per player count, votes as numbers. "4+" means more than 4.
 */
export type PlayerCountPoll = [
  players: string,
  best: number,
  recommended: number,
  notRecommended: number,
][];

/** Player counts as text, "5+" meaning five or more */
export interface PlayerCounts {
  best: string[];
  /** Includes the best ones */
  recommended: string[];
}

/**
 * Best: "Best" got more votes than either other answer.
 * Recommended: "Best" and "Recommended" together outnumber "Not Recommended".
 * Null when there is no poll or no count qualifies.
 */
export function playerCounts(json: string | null): PlayerCounts | null {
  if (!json) return null;
  let poll: PlayerCountPoll;
  try {
    poll = JSON.parse(json);
  } catch {
    return null;
  }

  const result: PlayerCounts = { best: [], recommended: [] };
  for (const [players, best, recommended, notRecommended] of poll) {
    const label = players.endsWith("+") ? `${parseInt(players, 10) + 1}+` : players;
    if (best > recommended && best > notRecommended) result.best.push(label);
    if (best + recommended > notRecommended) result.recommended.push(label);
  }
  return result.recommended.length > 0 || result.best.length > 0 ? result : null;
}

/** ["1","2","3","5+"] -> "1–3, 5+" */
export function formatPlayerCounts(counts: string[]): string {
  const ranges: { from: number; to: number; orMore: boolean }[] = [];
  for (const count of counts) {
    const n = parseInt(count, 10);
    const orMore = count.endsWith("+");
    const last = ranges.at(-1);
    if (last && n === last.to + 1) Object.assign(last, { to: n, orMore });
    else ranges.push({ from: n, to: n, orMore });
  }
  return ranges
    .map(({ from, to, orMore }) => {
      if (orMore) return `${from}+`;
      return from === to ? `${from}` : `${from}–${to}`;
    })
    .join(", ");
}
