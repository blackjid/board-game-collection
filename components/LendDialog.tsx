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
import { ContributorSelector, type Contributor } from "@/components/ContributorSelector";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import type { LoanData } from "@/lib/loans";
import { localToday } from "@/lib/return-game";
import { onFormSubmit } from "@/lib/utils";

/** Lends a game or, given its open `loan`, corrects it. Render it only while open */
export function LendDialog({
  game,
  loan,
  onClose,
  onSaved,
}: {
  game: { id: string; name: string };
  loan?: LoanData;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [player, setPlayer] = useState<Contributor | null>(
    loan?.playerId ? { id: loan.playerId, displayName: loan.to } : null
  );
  const [lentAt, setLentAt] = useState(loan?.lentAt ?? localToday());
  const [note, setNote] = useState(loan?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const save = async () => {
    if (!player || !lentAt) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/games/${game.id}/loan`, {
        method: loan ? "PATCH" : "POST",
        body: { playerId: player.id, lentAt, note },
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
          <DialogTitle>{loan ? "Edit loan" : `Lend ${game.name}`}</DialogTitle>
          <DialogDescription>
            {loan
              ? `Who has "${game.name}". Only signed-in people see this.`
              : "It stays in your collection, and out of the picker until it is back."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(save)} className="grid min-w-0 gap-4">
          <DialogBody>
            <div className="space-y-1.5">
              <Label htmlFor="loan-player">To</Label>
              <ContributorSelector
                id="loan-player"
                required
                value={player}
                onChange={setPlayer}
                className="h-10 max-md:h-11 w-full"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loan-day">Since</Label>
              <Input
                id="loan-day"
                type="date"
                className="h-10 max-md:h-11 w-44"
                value={lentAt}
                onChange={(e) => setLentAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loan-note">
                Note <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="loan-note"
                className="h-10 max-md:h-11"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <ErrorNote error={error} fallback="Failed to save" />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !player || !lentAt}>
              {saving ? "Saving..." : loan ? "Save" : "Lend"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
