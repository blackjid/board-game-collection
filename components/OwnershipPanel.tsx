"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { formatDay } from "@/lib/format-day";
import { toastError } from "@/lib/toast-error";
import type { Ownership } from "@/lib/ownership";

/** The game's record in the collection, on its page. Signed-in viewers only */
export function OwnershipPanel({
  gameId,
  ownership,
  canEdit,
}: {
  gameId: string;
  ownership: Ownership;
  canEdit: boolean;
}) {
  const router = useRouter();
  // The form's values while it is open
  const [draft, setDraft] = useState<Ownership | null>(null);
  const [saving, setSaving] = useState(false);
  const { previouslyOwned, synced, acquisitionDate, notes } = ownership;

  // Opening and closing the form removes what had focus: hand it on
  const editButton = useRef<HTMLButtonElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const wasEditing = useRef(false);
  const editing = !!draft;
  useEffect(() => {
    if (editing) dateInput.current?.focus();
    else if (wasEditing.current) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const patch = async (body: object) => {
    setSaving(true);
    try {
      await apiFetch(`/api/games/${gameId}/ownership`, { method: "PATCH", body });
      setDraft(null);
      router.refresh();
    } catch (error) {
      toastError(error, "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    void patch({
      acquisitionDate: draft.acquisitionDate || null,
      notes: draft.notes,
      ...(!draft.synced && { owned: !draft.previouslyOwned }),
    });
  };

  if (!canEdit && !previouslyOwned && !acquisitionDate && !notes) return null;

  return (
    <div className="mb-6 sm:mb-8 rounded-lg border border-border bg-muted/30 p-3 text-sm">
      {draft ? (
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="acquired">Acquired on</Label>
            <Input
              id="acquired"
              ref={dateInput}
              type="date"
              className="w-44"
              value={draft.acquisitionDate ?? ""}
              onChange={(e) => setDraft({ ...draft, acquisitionDate: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ownership-notes">Notes</Label>
            <textarea
              id="ownership-notes"
              rows={3}
              maxLength={2000}
              value={draft.notes ?? ""}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm"
            />
          </div>
          {!draft.synced && (
            <Label className="flex items-center gap-2">
              <Checkbox
                checked={draft.previouslyOwned}
                onCheckedChange={(checked) =>
                  setDraft({ ...draft, previouslyOwned: checked === true })
                }
              />
              Previously owned
            </Label>
          )}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            {previouslyOwned && <Badge variant="secondary">Previously owned</Badge>}
            {acquisitionDate && (
              <p className="text-muted-foreground">
                Acquired {formatDay(new Date(acquisitionDate))}
              </p>
            )}
            {notes && <p className="whitespace-pre-line break-words">{notes}</p>}
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              {previouslyOwned && synced && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void patch({ owned: true })}
                >
                  I still own this
                </Button>
              )}
              <Button
                ref={editButton}
                size="sm"
                variant="ghost"
                onClick={() => setDraft(ownership)}
              >
                Edit collection details
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
