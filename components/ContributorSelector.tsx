"use client";

import { useState, useEffect, useRef } from "react";
import { Check, ChevronsUpDown, Plus, User } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Autocomplete } from "@/components/ui/autocomplete";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { PlayerSearchResult } from "@/types/player";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import { playerWithFullName } from "@/lib/player-name";
import { useFrequentPlayers } from "@/lib/use-frequent-players";

// ============================================================================
// Types
// ============================================================================

export interface Contributor {
  id: string;
  displayName: string;
}

interface ContributorSelectorProps {
  /** Selected contributor (null = not specified) */
  value: Contributor | null;
  /** Callback when contributor changes */
  onChange: (contributor: Contributor | null) => void;
  /** Additional class names */
  className?: string;
  id?: string;
  /** Someone has to be chosen: no "Not specified" */
  required?: boolean;
  /** What nobody chosen means */
  noneLabel?: string;
  /** Whether the selector is disabled */
  disabled?: boolean;
}

// ============================================================================
// Contributor Selector Component
// ============================================================================

export function ContributorSelector({
  value,
  onChange,
  className,
  id,
  required = false,
  noneLabel = "Not specified",
  disabled = false,
}: ContributorSelectorProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [players, setPlayers] = useState<PlayerSearchResult[]>([]);
  const frequent = useFrequentPlayers(open);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<unknown>(null);
  const [createError, setCreateError] = useState<unknown>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

  // Search for players
  const searchPlayers = async (query: string) => {
    if (!query.trim()) {
      setPlayers([]);
      return;
    }

    setLoading(true);
    setSearchError(null);
    setCreateError(null);
    try {
      const data = await apiFetch<{ players?: PlayerSearchResult[] }>(
        `/api/players?search=${encodeURIComponent(query)}`
      );
      setPlayers(data.players || []);
    } catch (error) {
      setPlayers([]);
      setSearchError(error);
    } finally {
      setLoading(false);
    }
  };

  // Reset search when popover closes
  if (!open && searchValue) setSearchValue("");
  // An emptied search drops the old answer at once
  if (!searchValue.trim() && (players.length > 0 || searchError || createError)) {
    setPlayers([]);
    setSearchError(null);
    setCreateError(null);
  }

  // Debounced search
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (searchValue.trim()) {
      searchTimeoutRef.current = setTimeout(() => {
        void searchPlayers(searchValue);
      }, 300);
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchValue]);

  // Handle selecting "Not specified" (no contributor)
  const handleSelectNotSpecified = () => {
    onChange(null);
    setOpen(false);
  };

  // Handle selecting an existing player
  const handleSelectPlayer = (player: PlayerSearchResult) => {
    onChange({ id: player.id, displayName: player.displayName });
    setOpen(false);
  };

  // Handle creating a new player
  const handleCreateNew = async () => {
    if (!searchValue.trim()) return;

    setCreateError(null);
    try {
      const data = await apiFetch<{ player: Contributor }>("/api/players", {
        method: "POST",
        body: { displayName: searchValue.trim() },
      });
      onChange({
        id: data.player.id,
        displayName: data.player.displayName,
      });
      setOpen(false);
    } catch (error) {
      setCreateError(error);
    }
  };

  const offered = searchValue.trim() ? players : frequent;

  // Display text for the button
  const displayText = value ? value.displayName : required ? "Choose a person" : noneLabel;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button id={id} variant="outline" role="combobox" aria-expanded={open} disabled={disabled} className={cn("justify-between font-normal", className)} />}>
          <span className="flex min-w-0 items-center gap-2">
            <User className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{displayText}</span>
          </span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
        </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0" align="start">
        <Autocomplete
          value={searchValue}
          onValueChange={setSearchValue}
          placeholder="Search players..."
          maxLength={100}
          rows={[
            !required && {
              actions: [
                {
                  id: "none",
                  onSelect: handleSelectNotSpecified,
                  content: (
                    <>
                      <Check
                        className={cn(
                          "mr-2 size-4",
                          value === null ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <User className="mr-2 size-4" />
                      {noneLabel}
                    </>
                  ),
                },
              ],
            },
            !required && !searchValue && <div role="separator" className="bg-border -mx-1 h-px" />,
            loading && (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Searching...
              </div>
            ),
            <ErrorNote
              key="search-error"
              error={searchError}
              fallback="Failed to search players"
              onRetry={() => void searchPlayers(searchValue)}
              className="m-2"
            />,
            <ErrorNote key="create-error" error={createError} fallback="Failed to create player" className="m-2" />,
            !loading && offered.length > 0 && {
              heading: "Players",
              actions: offered.map((player) => ({
                id: player.id,
                onSelect: () => handleSelectPlayer(player),
                content: (
                  <>
                    <Check
                      className={cn(
                        "mr-2 size-4",
                        value?.id === player.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {playerWithFullName(player)}
                  </>
                ),
              })),
            },
            !!searchValue.trim() && {
              heading: "Create new",
              actions: [
                {
                  id: "create",
                  onSelect: handleCreateNew,
                  content: (
                    <>
                      <Plus className="mr-2 size-4" />
                      Create &quot;{searchValue}&quot;
                    </>
                  ),
                },
              ],
            },
          ]}
        />
      </PopoverContent>
    </Popover>
  );
}
