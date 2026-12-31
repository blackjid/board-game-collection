import { normalizeForSearch } from "@/lib/utils";

/**
 * When two names mean the same tracked player: case and surrounding spaces are
 * ignored, accents are not. Shared by the server and PlayerInput.
 */
export const playerNameKey = (name: string) => name.trim().normalize("NFC").toLowerCase();

/**
 * Check if a player matches the search query (accent-insensitive)
 */
export function playerMatchesQuery(
  player: { displayName: string; firstName: string | null; lastName: string | null },
  query: string
): boolean {
  const normalizedQuery = normalizeForSearch(query);
  return (
    normalizeForSearch(player.displayName).includes(normalizedQuery) ||
    normalizeForSearch(player.firstName ?? "").includes(normalizedQuery) ||
    normalizeForSearch(player.lastName ?? "").includes(normalizedQuery)
  );
}

/** "Nacho (Ignacio Gómez)": the full name only where it says something new */
export function playerWithFullName(player: { displayName: string; firstName: string | null; lastName: string | null }): string {
  const full = [player.firstName, player.lastName].filter(Boolean).join(" ");
  return full && playerNameKey(full) !== playerNameKey(player.displayName) ? `${player.displayName} (${full})` : player.displayName;
}

interface Named {
  id: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
}

/**
 * The name to show for each of all players, given oldest first. Two people can
 * share a display name: they then show their full name, and a number if that does
 * not tell them apart either.
 */
export function labelPlayers(players: Named[]): Map<string, string> {
  const count = (names: string[]) => {
    const counts = new Map<string, number>();
    for (const name of names) {
      const key = playerNameKey(name);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };

  const shared = count(players.map((p) => p.displayName));
  const full = players.map((p) =>
    shared.get(playerNameKey(p.displayName))! > 1
      ? [p.firstName, p.lastName].filter(Boolean).join(" ") || p.displayName
      : p.displayName
  );
  const stillShared = count(full);
  const seen = new Map<string, number>();

  return new Map(
    players.map((player, i) => {
      const key = playerNameKey(full[i]);
      if (stillShared.get(key)! < 2) return [player.id, full[i]];
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return [player.id, `${full[i]} (${n})`];
    })
  );
}

/**
 * Players who share a name and are not told apart by more than a number: some of
 * them has no full name, or the same one. Whole groups, in the order given.
 */
export function unclearNamesakes<T extends Named>(players: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const player of players) {
    const key = playerNameKey(player.displayName);
    groups.set(key, [...(groups.get(key) ?? []), player]);
  }
  const full = (p: Named) => playerNameKey([p.firstName, p.lastName].filter(Boolean).join(" "));
  return [...groups.values()].filter((group) => {
    const names = group.map(full);
    return group.length > 1 && (names.includes("") || new Set(names).size < names.length);
  });
}
