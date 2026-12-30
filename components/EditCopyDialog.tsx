"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import type { Ownership } from "@/lib/ownership";
import { onFormSubmit } from "@/lib/utils";

/** When the collection's copy was acquired, and notes on it. Render it only while open */
export function EditCopyDialog({
  game,
  ownership,
  onClose,
  onSaved,
}: {
  game: { id: string; name: string };
  ownership: Ownership;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(ownership.acquisitionDate ?? "");
  const [notes, setNotes] = useState(ownership.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/games/${game.id}/ownership`, {
        method: "PATCH",
        body: { acquisitionDate: date || null, notes },
      });
      onSaved();
      onClose();
    } catch (error) {
      setError(error);
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent fullOnPhone className="wrap-anywhere sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit details</DialogTitle>
          <DialogDescription>
            About your copy of &quot;{game.name}&quot;. Only signed-in people see this.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(save)} className="grid min-w-0 gap-4">
          <DialogBody>
            <div className="space-y-1.5">
              <Label htmlFor="acquired">Acquired on</Label>
              <Input
                id="acquired"
                type="date"
                className="w-44"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownership-notes">Notes</Label>
              <textarea
                id="ownership-notes"
                rows={3}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm"
              />
            </div>
            <ErrorNote error={error} fallback="Failed to save" />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
