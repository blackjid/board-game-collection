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

/** A player tag's parts: fewest, best (highlighted) and most */
export interface PlayerTagParts {
  low: string | null;
  best: string | null;
  high: string | null;
  /** The same as words, e.g. "2 to 7 players, best with 4 to 5" */
  label: string;
}

/** "1–3, 5+" -> "1 to 3 or 5 or more" */
function spokenCounts(counts: string[]): string {
  const parts = formatPlayerCounts(counts)
    .replace(/–/g, " to ")
    .replace(/\+/g, " or more")
    .split(", ");
  const last = parts.pop()!;
  return parts.length > 0 ? `${parts.join(", ")} or ${last}` : last;
}

/**
 * Only best counts the box allows are highlighted (the poll also votes on
 * others); the label names them all. An end that is itself best is left out.
 * Null when nothing is known.
 */
export function playerTag(
  min: number | null,
  max: number | null,
  best: string[] = []
): PlayerTagParts | null {
  if (min && max && min > max) [min, max] = [max, min];
  const inBox = (n: number) => (!min || n >= min) && (!max || n <= max);
  const shown = best.flatMap((count) => {
    const n = parseInt(count, 10);
    // "5+" reaches as far as the box does
    if (count.endsWith("+") && max) {
      return Array.from({ length: Math.max(0, max - n + 1) }, (_, i) => `${n + i}`).filter((c) =>
        inBox(Number(c))
      );
    }
    return inBox(n) ? [count] : [];
  });

  let players = "";
  if (min && max && min !== max) players = `${min} to ${max} players`;
  else if (min && max) players = `${min} ${min === 1 ? "player" : "players"}`;
  else if (min) players = `at least ${min} ${min === 1 ? "player" : "players"}`;
  else if (max) players = `up to ${max} ${max === 1 ? "player" : "players"}`;
  if (!players && best.length === 0) return null;

  const bestWords = best.length > 0 ? `best with ${spokenCounts(best)}` : "";
  const label = players
    ? [players, bestWords].filter(Boolean).join(", ")
    : `Best with ${spokenCounts(best)} players`;

  if (shown.length === 0) {
    let range: string | null = null;
    if (min && max) range = min === max ? `${min}` : `${min}–${max}`;
    else if (min) range = `${min}+`;
    else if (max) range = `up to ${max}`;
    return { low: range, best: null, high: null, label };
  }

  const isBest = new Set(shown.map((count) => parseInt(count, 10)));
  const bestText = formatPlayerCounts(shown);
  let high = max && max !== min && !isBest.has(max) ? `${max}` : null;
  // No known most: the box goes on, unless the best already says so
  if (!max && !bestText.endsWith("+")) high = "+";
  return { low: min && !isBest.has(min) ? `${min}` : null, best: bestText, high, label };
}
