import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";

/** Today where the reader is, "2026-12-28" */
export function localToday(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** A lent game is back, as of today; Undo takes it back */
export async function returnGame(game: { id: string; name: string }, onChange: () => void) {
  const save = async (returnedAt: string | null, failure: string) => {
    try {
      await apiFetch(`/api/games/${game.id}/loan`, { method: "PATCH", body: { returnedAt } });
      onChange();
      return true;
    } catch (error) {
      toastError(error, failure);
      return false;
    }
  };
  if (!(await save(localToday(), "Failed to mark as returned"))) return;
  toast(`${game.name} is back`, {
    action: { label: "Undo", onClick: () => void save(null, "Failed to undo") },
  });
}
