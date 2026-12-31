"use client";

import { useState, useEffect, useRef } from "react";
import { Plus, UserX } from "lucide-react";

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

interface AddPlayerProps {
  onPick: (player: PrefillPlayer) => void;
  /** Players chosen already: not offered before something is typed */
  exclude: (string | null | undefined)[];
}

// ============================================================================
// Add player
// ============================================================================

/** A button that searches for a player to add, new ones and guests too */
export function AddPlayer({ onPick, exclude }: AddPlayerProps) {
  const [value, setValue] = useState("");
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
    onPick({ name, playerId: id, isGuest: guest });
    setValue("");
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
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="secondary"
            role="combobox"
            aria-label="Add player"
            aria-expanded={open}
            className="h-11 rounded-full px-4 text-[15px] md:h-9 md:px-3.5 md:text-sm"
          />
        }
      >
        <Plus className="size-4" />
        Add player
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0" align="start">
        <Autocomplete
          value={value}
          onValueChange={setValue}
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
                content: playerWithFullName(player),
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
