"use client";

import { FolderPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorNote } from "@/components/ErrorNote";
import { LockedIcon } from "@/components/LockedIcon";
import { cn } from "@/lib/utils";

interface AddToListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gameCount: number;
  lists: { id: string; name: string; gameCount: number; isLocked?: boolean }[];
  adding: boolean;
  addError: unknown;
  loadError: unknown;
  onRetryLoad: () => void;
  onAdd: (listId: string) => void;
}

export function AddToListDialog({
  open,
  onOpenChange,
  gameCount,
  lists,
  adding,
  addError,
  loadError,
  onRetryLoad,
  onAdd,
}: AddToListDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <div className="size-12 rounded-full bg-primary/20 flex items-center justify-center">
              <FolderPlus className="size-6 text-primary" />
            </div>
            Add to list
          </DialogTitle>
          <DialogDescription>
            Add {gameCount} game{gameCount !== 1 ? "s" : ""} to a list
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-4">
          <ErrorNote error={addError} fallback="Failed to add to list" />
          <ErrorNote
            error={loadError}
            fallback="Failed to load your lists"
            onRetry={onRetryLoad}
          />
          {loadError ? null : lists.length === 0 ? (
            <p className="text-muted-foreground text-sm text-center py-4">
              No lists available. Create a list first.
            </p>
          ) : (
            lists.map((collection) => (
              <button
                key={collection.id}
                onClick={() => onAdd(collection.id)}
                disabled={adding || collection.isLocked}
                className={cn(
                  "w-full flex items-center gap-2 p-3 rounded-lg text-left transition-colors",
                  "bg-muted/50",
                  adding || collection.isLocked ? "opacity-50 cursor-not-allowed" : "hover:bg-muted"
                )}
              >
                <span className="min-w-0 font-medium text-foreground wrap-anywhere">{collection.name}</span>
                {collection.isLocked && <LockedIcon />}
                <span className="ml-auto shrink-0 text-sm text-muted-foreground">
                  {collection.gameCount} game{collection.gameCount !== 1 ? "s" : ""}
                </span>
              </button>
            ))
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
