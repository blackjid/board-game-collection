const DAY_MS = 86_400_000;

/** When a game was last played, in words. Dates are compared as UTC days */
export function playedAgo(lastPlayed: string | null, now = Date.now()): string {
  if (!lastPlayed) return "Never played";
  const days = Math.floor(now / DAY_MS) - Math.floor(Date.parse(lastPlayed) / DAY_MS);
  if (days < 1) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 730) return `${Math.round(days / 30)} months ago`;
  return `${Math.floor(days / 365)} years ago`;
}
