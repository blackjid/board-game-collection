import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";

/** Mark a game as previously owned, at once: nothing is lost, and Undo takes it back */
export async function removeFromCollection(game: { id: string; name: string }, onChange: () => void) {
  const setOwned = async (owned: boolean, failure: string) => {
    try {
      await apiFetch(`/api/games/${game.id}/ownership`, { method: "PATCH", body: { owned } });
      onChange();
      return true;
    } catch (error) {
      toastError(error, failure);
      return false;
    }
  };
  if (!(await setOwned(false, "Failed to remove game"))) return;
  toast(`${game.name} moved to Previously owned`, {
    action: { label: "Undo", onClick: () => void setOwned(true, "Failed to undo") },
  });
}
