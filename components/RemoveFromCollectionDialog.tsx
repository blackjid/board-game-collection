"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import { useResetOnOpen } from "@/lib/hooks";

/** Asks why a game leaves the collection: only a mistake forgets it was there */
export function RemoveFromCollectionDialog({
  open,
  onOpenChange,
  game,
  synced = false,
  onRemoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game: { id: string; name: string };
  /** Known to come from BoardGameGeek, which would add it back: no mistake then */
  synced?: boolean;
  onRemoved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useResetOnOpen(open, game.id, () => setError(null));

  const remove = async (request: { method: string; body?: object }) => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/games/${game.id}/ownership`, request);
      onOpenChange(false);
      onRemoved();
    } catch (error) {
      setError(error);
    } finally {
      setSaving(false);
    }
  };

  const option = (title: string, detail: string, request: { method: string; body?: object }) => (
    <Button
      type="button"
      variant="outline"
      disabled={saving}
      onClick={() => void remove(request)}
      className="h-auto w-full flex-col items-start gap-0.5 whitespace-normal py-3 text-left"
    >
      <span className="font-medium">{title}</span>
      <span className="text-xs font-normal text-muted-foreground">{detail}</span>
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Remove from collection?</DialogTitle>
          <DialogDescription>
            Why is &quot;{game.name}&quot; leaving? Its plays and lists stay either way.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <ErrorNote error={error} fallback="Failed to remove game" />
          {option("No longer own it", "Sold or given away. Kept under “Previously owned”.", {
            method: "PATCH",
            body: { owned: false },
          })}
          {!synced &&
            option("Added by mistake", "Never owned. Its date and notes are erased. If your BoardGameGeek collection lists it, the next sync adds it back.", {
              method: "DELETE",
            })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
