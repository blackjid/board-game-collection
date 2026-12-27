"use client";

import { useState, useEffect, useRef } from "react";
import { Check, ChevronsUpDown, Plus, User } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { PlayerSearchResult } from "@/types/player";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";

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
  disabled = false,
}: ContributorSelectorProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [players, setPlayers] = useState<PlayerSearchResult[]>([]);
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

  // Format player display name with details
  const formatPlayerDisplay = (player: PlayerSearchResult) => {
    if (player.firstName || player.lastName) {
      return `${player.displayName} (${[player.firstName, player.lastName].filter(Boolean).join(" ")})`;
    }
    return player.displayName;
  };

  // Display text for the button
  const displayText = value ? value.displayName : "Not specified";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("justify-between font-normal", className)}
        >
          <span className="flex items-center gap-2">
            <User className="size-4 text-muted-foreground" />
            {displayText}
          </span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search players..."
            value={searchValue}
            maxLength={100}
            onValueChange={setSearchValue}
          />
          <CommandList>
            {/* "Not specified" option - always visible */}
            <CommandGroup>
              <CommandItem onSelect={handleSelectNotSpecified}>
                <Check
                  className={cn(
                    "mr-2 size-4",
                    value === null ? "opacity-100" : "opacity-0"
                  )}
                />
                <User className="mr-2 size-4" />
                Not specified
              </CommandItem>
            </CommandGroup>

            <CommandSeparator />

            {loading && (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Searching...
              </div>
            )}
            {!loading && !searchError && players.length === 0 && searchValue.trim() && (
              <CommandEmpty>No players found.</CommandEmpty>
            )}
            <ErrorNote
              error={searchError}
              fallback="Failed to search players"
              onRetry={() => void searchPlayers(searchValue)}
              className="m-2"
            />
            <ErrorNote error={createError} fallback="Failed to create player" className="m-2" />
            {!loading && players.length > 0 && (
              <CommandGroup heading="Players">
                {players.map((player) => (
                  <CommandItem
                    key={player.id}
                    value={player.id}
                    onSelect={() => handleSelectPlayer(player)}
                  >
                    <Check
                      className={cn(
                        "mr-2 size-4",
                        value?.id === player.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {formatPlayerDisplay(player)}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {searchValue.trim() && (
              <>
                {players.length > 0 && <CommandSeparator />}
                <CommandGroup heading="Create New">
                  <CommandItem onSelect={handleCreateNew}>
                    <Plus className="mr-2 size-4" />
                    Create &quot;{searchValue}&quot;
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
