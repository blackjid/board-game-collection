"use client";

import { useState } from "react";

import { ErrorNote } from "@/components/ErrorNote";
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
import { apiFetch } from "@/lib/api-client";
import { MAX_HOUSE_RULES } from "@/lib/rulebook-types";
import { onFormSubmit } from "@/lib/utils";

/** Render it only while open */
export function HouseRulesDialog({
  game,
  text: saved,
  onClose,
  onSaved,
}: {
  game: { id: string; name: string };
  text: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [text, setText] = useState(saved ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/games/${game.id}/house-rules`, { method: "PATCH", body: { text } });
      onSaved();
      onClose();
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent fullOnPhone className="wrap-anywhere sm:max-w-md">
        <DialogHeader>
          <DialogTitle>House rules</DialogTitle>
          <DialogDescription>
            What you play differently in {game.name}. Ask gives the official rule first, then yours.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(save)} className="grid min-w-0 gap-4">
          <DialogBody>
            <textarea
              aria-label="House rules"
              rows={8}
              maxLength={MAX_HOUSE_RULES}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="For example: with two players we deal seven cards."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm"
            />
            <ErrorNote error={error} fallback="Failed to save the house rules" />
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
