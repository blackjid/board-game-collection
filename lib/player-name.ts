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
