/** Game ids a sync would not mark as previously owned without an admin's word */
export function parseHeldRemovals(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    return JSON.parse(json);
  } catch {
    return [];
  }
}

/**
 * Whether BGG's answer is too much smaller than the collection to be believed:
 * it lists nothing at all, or more than 5 games and more than a fifth of the
 * synced ones are missing. Someone selling a few games passes; a truncated or
 * wrong answer does not.
 */
export function isSuspiciousRemoval(listed: number, owned: number, missing: number): boolean {
  return missing > 0 && (listed === 0 || missing > Math.max(5, owned * 0.2));
}
