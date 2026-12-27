"use client";

import { useState, useEffect, useRef } from "react";
import { Check, ChevronsUpDown, Plus, UserX } from "lucide-react";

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
import { playerNameKey } from "@/lib/player-name";

// ============================================================================
// Types
// ============================================================================

interface PlayerInputProps {
  value: string;
  playerId?: string | null;
  isGuest?: boolean;
  /** Shown for a linked player instead of the name, when others share it */
  label?: string;
  onChange: (name: string, playerId?: string | null, isGuest?: boolean) => void;
  placeholder?: string;
  className?: string;
}

// ============================================================================
// Player Input Component
// ============================================================================

export function PlayerInput({
  value,
  playerId,
  isGuest = false,
  label,
  onChange,
  placeholder = "Player name",
  className,
}: PlayerInputProps) {
  const [open, setOpen] = useState(false);
  const [players, setPlayers] = useState<PlayerSearchResult[]>([]);
  // The query `players` answers
  const [searched, setSearched] = useState("");
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<unknown>(null);
  const latestQuery = useRef("");
  const searchTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

  // Search for players
  const searchPlayers = async (query: string) => {
    latestQuery.current = query;
    if (!query.trim()) {
      setPlayers([]);
      return;
    }

    setLoading(true);
    setSearchError(null);
    try {
      const data = await apiFetch<{ players?: PlayerSearchResult[] }>(
        `/api/players?search=${encodeURIComponent(query)}`
      );
      // A slow answer to older typing must not win
      if (query !== latestQuery.current) return;
      setPlayers(data.players || []);
      setSearched(query);
    } catch (error) {
      setPlayers([]);
      setSearchError(error);
    } finally {
      setLoading(false);
    }
  };

  // An emptied field drops the old answer at once
  if (!value.trim() && (players.length > 0 || searchError)) {
    setPlayers([]);
    setSearchError(null);
  }

  // Debounced search
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (value.trim()) {
      searchTimeoutRef.current = setTimeout(() => {
        void searchPlayers(value);
      }, 300);
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [value]);

  // Handle selecting an existing player
  const handleSelectPlayer = (player: PlayerSearchResult) => {
    onChange(player.displayName, player.id, false);
    setOpen(false);
  };

  // Track a new name: the player is created when the play is saved
  const handleCreateNew = () => {
    if (!value.trim()) return;
    onChange(value.trim(), null, false);
    setOpen(false);
  };

  // Handle adding as guest (no player entity)
  const handleAddAsGuest = () => {
    if (!value.trim()) return;
    onChange(value.trim(), null, true);
    setOpen(false);
  };

  // "Create" waits for the answer to what is typed, and is not offered when a
  // save would reuse an existing player anyway
  const canCreate =
    !!searchError ||
    (searched === value &&
      !players.some((p) => playerNameKey(p.displayName) === playerNameKey(value)));

  // Format player display name with details
  const formatPlayerDisplay = (player: PlayerSearchResult) => {
    if (player.firstName || player.lastName) {
      return `${player.displayName} (${[player.firstName, player.lastName].filter(Boolean).join(" ")})`;
    }
    return player.displayName;
  };

  // Get display label based on player type
  const getTypeLabel = () => {
    if (playerId) return null; // Linked to existing player - no label needed
    if (isGuest) return "Guest";
    return null;
  };

  const typeLabel = getTypeLabel();

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // An old search error is replaced by a fresh answer
        if (next && searchError) void searchPlayers(value);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            "justify-between font-normal",
            open && "ring-0 focus-visible:ring-0",
            className
          )}
        >
          <span className={cn("flex items-center gap-2", !value && "text-muted-foreground")}>
            {(playerId && label) || value || placeholder}
            {typeLabel && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                {typeLabel}
              </span>
            )}
          </span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search players..."
            maxLength={100}
            value={value}
            onValueChange={(newValue) => onChange(newValue, null, false)}
          />
          <CommandList>
            {loading && (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Searching...
              </div>
            )}
            {!loading && !searchError && players.length === 0 && value.trim() && (
              <CommandEmpty>No players found.</CommandEmpty>
            )}
            <ErrorNote
              error={searchError}
              fallback="Failed to search players"
              onRetry={() => void searchPlayers(value)}
              className="m-2"
            />
            {!loading && players.length > 0 && (
              <CommandGroup heading="Existing Players">
                {players.map((player) => (
                  <CommandItem
                    key={player.id}
                    value={player.id}
                    onSelect={() => handleSelectPlayer(player)}
                  >
                    <Check
                      className={cn(
                        "mr-2 size-4",
                        playerId === player.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {formatPlayerDisplay(player)}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {value.trim() && (
              <>
                {players.length > 0 && <CommandSeparator />}
                <CommandGroup heading="Add Player">
                  {canCreate && (
                    <CommandItem onSelect={handleCreateNew}>
                      <Plus className="mr-2 size-4" />
                      Create &quot;{value}&quot; as tracked player
                    </CommandItem>
                  )}
                  <CommandItem onSelect={handleAddAsGuest}>
                    <UserX className="mr-2 size-4" />
                    Add &quot;{value}&quot; as guest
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
