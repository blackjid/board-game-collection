import { apiFetch } from "@/lib/api-client";

// Client-safe.

export interface BulkGame {
  gameId: string;
  name?: string;
  yearPublished?: number | null;
  isExpansion?: boolean;
}

/**
 * Add, remove or assign games in a list, all or none. What already holds (a
 * game already there, or already gone) counts as done.
 */
export const updateListGames = (
  collectionId: string,
  action: "add" | "remove" | "contributor",
  games: (string | BulkGame)[],
  contributorId?: string | null
) =>
  apiFetch<{ count: number }>(`/api/collections/${collectionId}/games/bulk`, {
    method: "POST",
    body: {
      action,
      games: games.map((game) => (typeof game === "string" ? { gameId: game } : game)),
      contributorId,
    },
  });
