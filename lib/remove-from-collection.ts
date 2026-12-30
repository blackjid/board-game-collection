import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";

interface GameRef {
  id: string;
  name: string;
}

async function setOwned(game: GameRef, owned: boolean, onChange: () => void, failure: string) {
  try {
    await apiFetch(`/api/games/${game.id}/ownership`, { method: "PATCH", body: { owned } });
    onChange();
    return true;
  } catch (error) {
    toastError(error, failure);
    return false;
  }
}

/** A game once owned is back in the collection */
export const ownAgain = (game: GameRef, onChange: () => void) =>
  setOwned(game, true, onChange, "Failed to save");

/** Mark a game as previously owned, at once: nothing is lost, and Undo takes it back */
export async function removeFromCollection(game: GameRef, onChange: () => void) {
  if (!(await setOwned(game, false, onChange, "Failed to save"))) return;
  toast(`${game.name} moved to Previously owned`, {
    action: { label: "Undo", onClick: () => void setOwned(game, true, onChange, "Failed to undo") },
  });
}
