"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import type { ExpansionOption } from "@/components/ExpansionSelector";

/**
 * The expansions of a game that are in the collection; none while loading or
 * without a game. An answer for an earlier game is dropped.
 */
export function useExpansions(gameId: string | null | undefined): ExpansionOption[] {
  const [expansions, setExpansions] = useState<ExpansionOption[]>([]);

  useEffect(() => {
    if (!gameId) return;
    let current = true;
    apiFetch<{ game: { expansions?: (ExpansionOption & { inCollection: boolean })[] } }>(
      `/api/games/${gameId}`
    )
      .then(({ game }) => {
        if (!current) return;
        setExpansions(
          (game.expansions || [])
            .filter((e) => e.inCollection)
            .map((e) => ({ id: e.id, name: e.name, thumbnail: e.thumbnail }))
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
