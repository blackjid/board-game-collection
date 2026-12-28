import { ApiError, apiFetch } from "@/lib/api-client";

// Client-safe.

export const MAX_BULK_GAMES = 1000;
export const BULK_GAME_LIMIT_MESSAGE = `At most ${MAX_BULK_GAMES} games at a time`;

export interface BulkGame {
  gameId: string;
  name?: string;
  yearPublished?: number | null;
  isExpansion?: boolean;
}

/**
 * Add, remove or assign games in a list, all or none. The count is the number
 * of games changed.
 */
export const updateListGames = async (
  collectionId: string,
  action: "add" | "remove" | "contributor",
  games: (string | BulkGame)[],
  contributorId?: string | null
) => {
  if (games.length > MAX_BULK_GAMES) throw new ApiError(BULK_GAME_LIMIT_MESSAGE, 400);
  return apiFetch<{ count: number }>(`/api/collections/${collectionId}/games/bulk`, {
    method: "POST",
    body: {
      action,
      games: games.map((game) => (typeof game === "string" ? { gameId: game } : game)),
      contributorId,
    },
  });
};

/** A locked list refuses to have games added or removed, or to be deleted */
export const setListLocked = (collectionId: string, isLocked: boolean) =>
  apiFetch(`/api/collections/${collectionId}`, { method: "PATCH", body: { isLocked } });
