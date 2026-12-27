"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { loadUpTo } from "@/lib/paging";
import { toastError } from "@/lib/toast-error";
import type { GamePlayPage } from "@/types/play";

/**
 * A play list that starts from the server's first page and loads more on
 * demand. Unlike useSyncedState, new server data (router.refresh()) does not
 * throw away loaded pages: as many plays as were on screen are fetched again.
 */
export function usePagedPlays(
  first: GamePlayPage,
  pageSize: number,
  gameId?: string,
  playerId?: string
) {
  const [page, setPage] = useState(first);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seen = useRef(first);
  const filter = `${gameId}/${playerId}`;
  const seenFilter = useRef(filter);
  const shown = useRef(first.items.length);
  // Only the latest load may write; a refresh supersedes one in flight
  const generation = useRef(0);
  const deleted = useRef(new Set<string>());

  const fetchPage = useCallback(
    async (cursor: string, limit: number): Promise<GamePlayPage> => {
      const params = new URLSearchParams({ cursor, limit: String(limit) });
      if (gameId) params.set("gameId", gameId);
      if (playerId) params.set("playerId", playerId);
      const data = await apiFetch<{
        plays: GamePlayPage["items"];
        nextCursor: string | null;
        total: number;
      }>(`/api/plays?${params}`);
      return { items: data.plays, nextCursor: data.nextCursor, total: data.total };
    },
    [gameId, playerId]
  );

  /** Whether the result was applied: a later load supersedes this one */
  const load = useCallback(
    async (run: () => Promise<GamePlayPage>, snapshot: GamePlayPage, onError: (e: unknown) => void) => {
      const current = ++generation.current;
      setLoading(true);
      setError(null);
      try {
        let next: GamePlayPage;
        let deletes: number;
        // A delete during the load leaves its total in doubt: ask again
        do {
          deletes = deleted.current.size;
          next = await run();
        } while (current === generation.current && deletes !== deleted.current.size);
        if (current !== generation.current) return false;
        const items = next.items.filter((play) => !deleted.current.has(play.id));
        // Nothing was fetched: the server's page may still count deleted plays
        const stale = next === snapshot ? next.items.length - items.length : 0;
        shown.current = items.length;
        setPage({ ...next, items, total: next.total - stale });
        return true;
      } catch (error) {
        if (current === generation.current) onError(error);
        return false;
      } finally {
        if (current === generation.current) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (seen.current === first) return;
    seen.current = first;
    // Another filter is another list: none of the loaded pages belong to it
    if (seenFilter.current !== filter) {
      seenFilter.current = filter;
      shown.current = first.items.length;
    }
    void load(
      async () => {
        try {
          return await loadUpTo(first, shown.current, 100, fetchPage);
        } catch (error) {
          // Later pages failed: the fresh first page still beats stale rows
          toastError(error, "Could not refresh the plays");
          return first;
        }
      },
      first,
      setError
    );
  }, [first, filter, fetchPage, load]);

  const loadMore = () => {
    if (!page.nextCursor) return;
    void load(
      () => loadUpTo(page, page.items.length + pageSize, pageSize, fetchPage),
      page,
      setError
    );
  };

  /**
   * Load until this many are on screen, for a jump further down the list.
   * Pages fetched before a failure stay. Null if another load took over.
   */
  const loadTo = async (count: number): Promise<{ error: unknown } | null> => {
    let failure: unknown = null;
    if (!page.nextCursor || page.items.length >= count) return { error: failure };
    const run = async () => {
      let result = page;
      failure = null;
      try {
        while (result.nextCursor && result.items.length < count) {
          const next = Math.min(count, result.items.length + 100);
          result = await loadUpTo(result, next, 100, fetchPage);
        }
      } catch (error) {
        failure = error;
      }
      return result;
    };
    return (await load(run, page, setError)) ? { error: failure } : null;
  };

  /** Drop a play the server has deleted */
  const remove = (id: string) => {
    deleted.current.add(id);
    shown.current -= 1;
    setPage((prev) => {
      const items = prev.items.filter((play) => play.id !== id);
      // Already gone: the last load counted this delete
      return items.length === prev.items.length ? prev : { ...prev, items, total: prev.total - 1 };
    });
  };

  return {
    plays: page.items,
    total: page.total,
    hasMore: !!page.nextCursor,
    loading,
    error,
    loadMore,
    loadTo,
    remove,
  };
}
