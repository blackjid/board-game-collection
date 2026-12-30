"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { Check, ChevronsUpDown, Plus, UserX } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Autocomplete } from "@/components/ui/autocomplete";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { PlayerSearchResult } from "@/types/player";
import type { PrefillPlayer } from "@/types/play";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import { useFrequentPlayers } from "@/lib/use-frequent-players";
import { playerMatchesQuery, playerNameKey, playerWithFullName } from "@/lib/player-name";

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
  /** Called with who is chosen, in place of `onChange`, which is then only for typing */
  onPick?: (player: PrefillPlayer) => void;
  /** Players chosen already: not offered before something is typed */
  exclude?: (string | null | undefined)[];
  /** What the button says, in place of the value */
  children?: ReactNode;
  "aria-label"?: string;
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
  onPick,
  exclude = [],
  children,
  "aria-label": ariaLabel,
}: PlayerInputProps) {
  const [open, setOpen] = useState(false);
  const [players, setPlayers] = useState<PlayerSearchResult[]>([]);
  const frequent = useFrequentPlayers(open);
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
      // Without a connection the answer is the saved list of everyone (public/sw.js)
      setPlayers((data.players || []).filter((p) => playerMatchesQuery(p, query.trim())).slice(0, 10));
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

  const choose = (name: string, id: string | null, guest: boolean) => {
    if (onPick) onPick({ name, playerId: id, isGuest: guest });
    else onChange(name, id, guest);
    setOpen(false);
  };

  // Handle selecting an existing player
  const handleSelectPlayer = (player: PlayerSearchResult) => {
    choose(player.displayName, player.id, false);
  };

  // Track a new name: the player is created when the play is saved
  const handleCreateNew = () => {
    if (!value.trim()) return;
    choose(value.trim(), null, false);
  };

  // Handle adding as guest (no player entity)
  const handleAddAsGuest = () => {
    if (!value.trim()) return;
    choose(value.trim(), null, true);
  };

  // "Create" waits for the answer to what is typed, and is not offered when a
  // save would reuse an existing player anyway
  const canCreate =
    !!searchError ||
    (searched === value &&
      !players.some((p) => playerNameKey(p.displayName) === playerNameKey(value)));

  // Get display label based on player type
  const getTypeLabel = () => {
    if (playerId) return null; // Linked to existing player - no label needed
    if (isGuest) return "Guest";
    return null;
  };

  const typeLabel = getTypeLabel();
  const typed = !!value.trim();
  const offered = typed ? players : frequent.filter((p) => !exclude.includes(p.id));

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // An old search error is replaced by a fresh answer
        if (next && searchError) void searchPlayers(value);
      }}
    >
      <PopoverTrigger render={<Button type="button" variant="outline" role="combobox" aria-label={ariaLabel} aria-expanded={open} className={cn(
            "justify-between font-normal",
            open && "ring-0 focus-visible:ring-0",
            className
          )} />}>
          {children ?? (
            <>
              <span className={cn("flex items-center gap-2", !value && "text-muted-foreground")}>
                {(playerId && label) || value || placeholder}
                {typeLabel && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                    {typeLabel}
                  </span>
                )}
              </span>
              <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
            </>
          )}
        </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0" align="start">
        <Autocomplete
          value={value}
          onValueChange={(newValue) => onChange(newValue, null, false)}
          placeholder="Search players..."
          maxLength={100}
          rows={[
            loading && (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Searching...
              </div>
            ),
            <ErrorNote
              key="search-error"
              error={searchError}
              fallback="Failed to search players"
              onRetry={() => void searchPlayers(value)}
              className="m-2"
            />,
            !loading && offered.length > 0 && {
              heading: typed ? "Existing players" : "Players",
              actions: offered.map((player) => ({
                id: player.id,
                stale: typed && searched !== value,
                onSelect: () => handleSelectPlayer(player),
                content: (
                  <>
                    <Check
                      className={cn(
                        "mr-2 size-4",
                        playerId === player.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {playerWithFullName(player)}
                  </>
                ),
              })),
            },
            typed && {
              heading: "Add player",
              actions: [
                ...(canCreate
                  ? [
                      {
                        id: "create",
                        onSelect: handleCreateNew,
                        content: (
                          <>
                            <Plus className="mr-2 size-4" />
                            Create &quot;{value}&quot; as tracked player
                          </>
                        ),
                      },
                    ]
                  : []),
                {
                  id: "guest",
                  onSelect: handleAddAsGuest,
                  content: (
                    <>
                      <UserX className="mr-2 size-4" />
                      Add &quot;{value}&quot; as guest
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

/** A button that searches for a player to add, new ones and guests too */
export function AddPlayer({
  onPick,
  exclude,
  children,
}: Required<Pick<PlayerInputProps, "onPick" | "exclude" | "children">>) {
  const [query, setQuery] = useState("");
  return (
    <PlayerInput
      value={query}
      onChange={setQuery}
      onPick={(player) => {
        onPick(player);
        setQuery("");
      }}
      exclude={exclude}
      aria-label="Add player"
      className="h-11 justify-center rounded-full border-transparent bg-secondary px-4 text-[15px] font-medium shadow-none dark:bg-secondary"
    >
      {children}
    </PlayerInput>
  );
}
