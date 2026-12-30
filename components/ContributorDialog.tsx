"use client";

import { useState } from "react";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ContributorSelector, type Contributor } from "@/components/ContributorSelector";
import { ErrorNote } from "@/components/ErrorNote";
import { useResetOnOpen } from "@/lib/hooks";
import { onFormSubmit } from "@/lib/utils";

interface ContributorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Says which game or games change */
  description: string;
  currentContributor?: Contributor | null;
  onSave: (contributor: Contributor | null) => Promise<void>;
}

export function ContributorDialog({
  open,
  onOpenChange,
  description,
  currentContributor = null,
  onSave,
}: ContributorDialogProps) {
  const [contributor, setContributor] = useState(currentContributor);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Reset state when dialog opens
  useResetOnOpen(open, currentContributor, () => {
    setContributor(currentContributor);
    setError(null);
  });

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await onSave(contributor);
      onOpenChange(false);
    } catch (error) {
      setError(error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent fullOnPhone className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change Contributor</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <form onSubmit={onFormSubmit(handleSave)} className="grid min-w-0 gap-4">
          <DialogBody>
            <ErrorNote error={error} fallback="Failed to update contributor. Please try again." />
            <div className="space-y-2">
              <Label>Contributor</Label>
              <ContributorSelector value={contributor} onChange={setContributor} className="w-full max-md:h-11" />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
