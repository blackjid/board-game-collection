import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api-client";
import type { PlayerSearchResult } from "@/types/player";

type Counted = PlayerSearchResult & { playCount?: number };

/**
 * Everyone, who plays most first: what a person picker shows before anything is
 * typed. Fetched each time `wanted` turns true. A failure shows nobody, and
 * searching still works.
 */
export function useFrequentPlayers(wanted: boolean): PlayerSearchResult[] {
  const [players, setPlayers] = useState<PlayerSearchResult[]>([]);

  useEffect(() => {
    if (!wanted) return;
    let current = true;
    apiFetch<{ players?: Counted[] }>("/api/players")
      .then(({ players = [] }) => {
        if (current) setPlayers([...players].sort((a, b) => (b.playCount ?? 0) - (a.playCount ?? 0)));
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [wanted]);

  return players;
}
