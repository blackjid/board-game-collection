"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";

import {
  GameSelectorDialog,
  type SelectedGame,
} from "@/components/GameSelectorDialog";
import {
  ContributorSelector,
  type Contributor,
} from "@/components/ContributorSelector";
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ErrorNote } from "@/components/ErrorNote";
import { updateListGames } from "@/lib/collection-requests";

// ============================================================================
// Types
// ============================================================================

interface AddGamesToListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  listName: string;
  /** IDs of games already in this list */
  existingGameIds: Set<string>;
  /** Whether to show contributor selection (for manual lists only) */
  showContributor?: boolean;
  /** The list is the main collection: offer BoardGameGeek only */
  isPrimary?: boolean;
  /** Its games are not owned: offer BoardGameGeek only */
  isWishlist?: boolean;
  onGamesAdded?: () => void;
}

type DialogStep = "select-games" | "confirm";

// ============================================================================
// Main Component
// ============================================================================

export function AddGamesToListDialog({
  open,
  onOpenChange,
  listId,
  listName,
  existingGameIds,
  showContributor = false,
  isPrimary = false,
  isWishlist = false,
  onGamesAdded,
}: AddGamesToListDialogProps) {
  const router = useRouter();
  const [step, setStep] = useState<DialogStep>("select-games");
  const [selectedGames, setSelectedGames] = useState<SelectedGame[]>([]);
  const [contributor, setContributor] = useState<Contributor | null>(null);
  const [showContributorSection, setShowContributorSection] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  
  // Track if we're transitioning to confirm step (to handle async state timing)
  const transitioningToConfirmRef = useRef(false);

  // Reset state when the dialog opens. Done while rendering, so the selector
  // never sees the previous selection.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStep("select-games");
      setSelectedGames([]);
      setContributor(null);
      setShowContributorSection(false);
      setError(null);
    }
  }

  // Handle games selected from the selector
  const handleGamesSelected = (games: SelectedGame[]) => {
    if (games.length === 0) return;
    
    setSelectedGames(games);
    
    // Always move to the confirm step, so the selection stays on screen if
    // adding fails. Without the contributor option, submit right away.
    transitioningToConfirmRef.current = true;
    setStep("confirm");
    if (!showContributor) {
      submitGames(games, null);
    }
  };

  // Handle game selector trying to close
  const handleGameSelectorOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      // If we're transitioning to confirmation step, don't close the parent
      if (transitioningToConfirmRef.current) {
        transitioningToConfirmRef.current = false;
        return;
      }
      // Otherwise, close the whole dialog
      onOpenChange(false);
    }
  };

  // Submit games to the API
  const submitGames = async (games: SelectedGame[], contrib: Contributor | null) => {
    setIsSubmitting(true);
    setError(null);

    try {
      await updateListGames(
        listId,
        "add",
        games.map(({ id, name, yearPublished, isExpansion }) => ({
          gameId: id,
          name,
          yearPublished,
          isExpansion,
        })),
        contrib?.id ?? null
      );
    } catch (error) {
      // Nothing was added: the selection stays, for a retry
      setError(error);
      return;
    } finally {
      setIsSubmitting(false);
    }
    onGamesAdded?.();
    router.refresh();
    onOpenChange(false);
  };

  const handleConfirm = () => {
    submitGames(selectedGames, contributor);
  };

  const handleBack = () => {
    setError(null);
    setStep("select-games");
  };

  // Show confirmation dialog with optional contributor
  if (step === "confirm") {
    return (
      <Dialog
        open={open}
        // Esc, X and overlay clicks would lose the result of a running request
        onOpenChange={(isOpen) => !isSubmitting && onOpenChange(isOpen)}
      >
        <DialogContent fullOnPhone className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add games to &quot;{listName}&quot;</DialogTitle>
            <DialogDescription>
              {selectedGames.length} game{selectedGames.length !== 1 ? "s" : ""} selected
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <div className="space-y-4 md:py-4">
              {/* Selected games summary */}
              <div className="space-y-2">
                <Label>Selected games</Label>
                <div className="max-h-40 overflow-y-auto rounded-md border border-border bg-muted/50 p-2">
                  <ul className="space-y-1 text-sm">
                    {selectedGames.map((game) => (
                      <li key={game.id} className="truncate">
                        {game.name}
                        {game.yearPublished && (
                          <span className="text-muted-foreground">
                            {" "}({game.yearPublished})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <ErrorNote error={error} />

              {/* Optional contributor section */}
              {showContributor && (
                <Collapsible
                  open={showContributorSection}
                  onOpenChange={setShowContributorSection}
                >
                  <CollapsibleTrigger render={<Button variant="ghost" size="sm" className="flex w-full justify-between px-0! hover:bg-transparent max-md:h-11" />}>
                      <span className="text-sm text-muted-foreground">
                        {contributor
                          ? `Contributor: ${contributor.displayName}`
                          : "Set contributor (optional)"}
                      </span>
                      {showContributorSection ? (
                        <ChevronUp className="size-4" />
                      ) : (
                        <ChevronDown className="size-4" />
                      )}
                    </CollapsibleTrigger>
                  <CollapsibleContent className="pt-2">
                    <ContributorSelector
                      value={contributor}
                      onChange={setContributor}
                      className="w-full"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Who brought these games?
                    </p>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
          </DialogBody>

          <DialogFooter>
            <Button variant="outline" onClick={handleBack} disabled={isSubmitting}>
              Back
            </Button>
            <Button onClick={handleConfirm} disabled={isSubmitting}>
              {isSubmitting
                ? "Adding..."
                : `Add ${selectedGames.length} game${selectedGames.length !== 1 ? "s" : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  // Show game selector dialog
  return (
    <GameSelectorDialog
      open={open && step === "select-games"}
      onOpenChange={handleGameSelectorOpenChange}
      mode="multi"
      title={`Add games to "${listName}"`}
      description={
        isPrimary
          ? "Find the games you own on BoardGameGeek."
          : isWishlist
            ? "Find the games you want on BoardGameGeek."
            : "Select games from your collection or search BoardGameGeek."
      }
      bggOnly={isPrimary || isWishlist}
      existingGameIds={existingGameIds}
      existingLabel={isPrimary ? "In collection" : "In list"}
      hasNextStep={showContributor}
      initialSelected={selectedGames}
      onSelect={handleGamesSelected}
    />
  );
}
