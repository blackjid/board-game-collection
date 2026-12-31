"use client";

import { useEffect, useState } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import type { GameDeletion } from "@/lib/delete-game";
import { markGone } from "@/lib/use-back";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function erased({ plays, asExpansion, lists, lockedLists, hasNotes, loans, rulebooks, hasHouseRules }: GameDeletion) {
  return [
    plays > 0 && `${count(plays, "play")}, with players and scores`,
    asExpansion > 0 && `Its use as an expansion in ${count(asExpansion, "other play")}`,
    lists > 0 && `Its place in ${count(lists, "list")}${lockedLists.length ? `, locked ones included: ${lockedLists.join(", ")}` : ""}`,
    hasNotes && "Its acquisition date and notes",
    loans > 0 && `The record of ${count(loans, "loan")}`,
    rulebooks > 0 && (rulebooks === 1 ? "Its rulebook" : `Its ${rulebooks} rulebooks`),
    hasHouseRules && "Its house rules",
  ].filter((line) => line !== false);
}

/** Deletes a game for good. Render it only while open */
export function DeleteGameDialog({
  game,
  owned,
  onClose,
  onDeleted,
}: {
  game: { id: string; name: string };
  /** In the collection now, so it could be removed instead */
  owned: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [deletion, setDeletion] = useState<GameDeletion | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let current = true;
    apiFetch<{ deletion: GameDeletion }>(`/api/games/${game.id}/deletion`)
      .then((data) => current && setDeletion(data.deletion))
      .catch((error) => current && setError(error));
    return () => {
      current = false;
    };
  }, [game.id]);

  const remove = async (plays: number) => {
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/games/${game.id}`, { method: "DELETE", body: { plays } });
      markGone(`/game/${game.id}`);
      onClose();
      onDeleted();
    } catch (error) {
      setError(error);
      setDeleting(false);
    }
  };

  const lines = deletion ? erased(deletion) : [];
  const blocked = !!deletion?.blockedBy;

  return (
    <AlertDialog open onOpenChange={(open) => !open && !deleting && onClose()}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {game.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {blocked
              ? `Only an admin can delete it: someone else logged ${count(deletion.blockedBy, "play")} with it.`
              : "Everything about this game is erased from the app. This cannot be undone."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!blocked && (
          <div className="min-h-5 text-sm" aria-live="polite">
            {!deletion && !error && <p className="text-muted-foreground">Checking what it has...</p>}
            {deletion && lines.length === 0 && (
              <p className="text-muted-foreground">It has no plays or notes, and is in no other list.</p>
            )}
            {lines.length > 0 && (
              <ul className="divide-y divide-border border-y border-border">
                {lines.map((line) => (
                  <li key={line} className="py-2 wrap-anywhere">
                    {line}
                  </li>
                ))}
              </ul>
            )}
            {owned && !!deletion?.plays && (
              <p className="mt-3 text-muted-foreground">
                Sold it or gave it away? Remove it from the collection instead, and its plays stay.
              </p>
            )}
          </div>
        )}
        <ErrorNote error={error} fallback="Failed to delete game" />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{blocked ? "Close" : "Cancel"}</AlertDialogCancel>
          {!blocked && (
            <Button
              variant="destructive"
              disabled={!deletion || deleting}
              onClick={() => deletion && void remove(deletion.plays)}
            >
              {deleting
                ? "Deleting..."
                : deletion?.plays
                  ? `Delete game and ${count(deletion.plays, "play")}`
                  : "Delete game"}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
