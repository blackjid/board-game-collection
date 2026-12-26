import { apiFetch, type ApiError } from "@/lib/api-client";

// Client-safe. A request whose outcome already holds counts as done.

const unless = (done: string) => (error: ApiError) => {
  if (error.message !== done) throw error;
};

export const addToCollection = (collectionId: string, body: object): Promise<unknown> =>
  apiFetch(`/api/collections/${collectionId}/games`, { method: "POST", body }).catch(
    unless("Game is already in this collection")
  );

export const removeFromCollection = (collectionId: string, gameId: string): Promise<unknown> =>
  apiFetch(`/api/collections/${collectionId}/games`, { method: "DELETE", body: { gameId } }).catch(
    unless("Game is not in this collection")
  );
