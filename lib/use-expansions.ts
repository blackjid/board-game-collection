"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import type { ExpansionOption } from "@/components/ExpansionSelector";

/**
 * The expansions of a game that are or were in the collection, the latter
 * marked; none while loading or without a game. An answer for an earlier game is dropped.
 */
export function useExpansions(gameId: string | null | undefined): ExpansionOption[] {
  const [expansions, setExpansions] = useState<ExpansionOption[]>([]);

  useEffect(() => {
    if (!gameId) return;
    let current = true;
    type Expansion = ExpansionOption & { inCollection: boolean; previouslyOwned?: boolean };
    apiFetch<{ game: { expansions?: Expansion[] } }>(`/api/games/${gameId}`)
      .then(({ game }) => {
        if (!current) return;
        setExpansions(
          (game.expansions || [])
            .filter((e) => e.inCollection || e.previouslyOwned)
            .map((e) => ({
              id: e.id,
              name: e.previouslyOwned ? `${e.name} (previously owned)` : e.name,
              thumbnail: e.thumbnail,
            }))
        );
      })
      .catch((error) => {
        if (current) toastError(error, "Could not load expansions");
      });
    return () => {
      current = false;
      setExpansions([]);
    };
  }, [gameId]);

  return expansions;
}
