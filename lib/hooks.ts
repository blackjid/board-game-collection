"use client";

import { useState, useCallback, useMemo, useLayoutEffect, useRef } from "react";

/**
 * A hook that syncs local state with a prop value while still allowing local mutations.
 *
 * This solves a common Next.js pattern where:
 * 1. A server component fetches data and passes it to a client component
 * 2. The client component needs local state for optimistic updates (e.g., deleting an item)
 * 3. After a dialog action, router.refresh() is called to re-fetch server data
 * 4. The local state needs to sync with the new prop value
 *
 * Without this hook, useState(initialValue) only uses the initial value on mount,
 * so router.refresh() doesn't update the UI.
 *
 * Implementation note: Stores the prop value directly as part of the state tuple
 * so we can detect when it changes and return the new value. This follows the
 * React-recommended pattern for adjusting state based on props during render.
 * See: https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
 *
 * @param propValue - The prop value from the parent (server) component
 * @returns [state, setState] - Same API as useState
 *
 * @example
 * ```tsx
 * // Instead of:
 * const [plays, setPlays] = useState(initialPlays);
 *
 * // Use:
 * const [plays, setPlays] = useSyncedState(initialPlays);
 * ```
 */
export function useSyncedState<T>(propValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  // Store both the current state and the prop value we derived it from
  // This lets us detect when the prop changes and update accordingly
  const [[state, prevProp], setStateAndProp] = useState<[T, T]>([propValue, propValue]);

  // Wrapper setState that only updates the state part, keeping track of current prop
  const setState: React.Dispatch<React.SetStateAction<T>> = useCallback(
    (action) => {
      setStateAndProp(([currentState, currentProp]) => {
        const newState = typeof action === "function"
          ? (action as (prev: T) => T)(currentState)
          : action;
        return [newState, currentProp];
      });
    },
    []
  );

  // If the prop has changed since we last saw it, return the new prop value
  // and schedule an update to sync the internal state
  if (prevProp !== propValue) {
    // During this render, return the new prop value
    // Also update the internal state for future renders
    setStateAndProp([propValue, propValue]);
    return [propValue, setState];
  }

  return [state, setState];
}

/**
 * A hook that provides both synced state and a refresh callback.
 *
 * Useful when you want to trigger a refresh after a mutation and have
 * the local state automatically update.
 *
 * @param propValue - The prop value from the parent (server) component
 * @param onRefresh - Optional callback when refresh is triggered (e.g., router.refresh())
 * @returns { state, setState, refresh } - State tuple plus a refresh function
 *
 * @example
 * ```tsx
 * const { state: plays, setState: setPlays, refresh } = useSyncedStateWithRefresh(
 *   initialPlays,
 *   () => router.refresh()
 * );
 *
 * // In dialog callback:
 * onPlayLogged: refresh
 * ```
 */
export function useSyncedStateWithRefresh<T>(
  propValue: T,
  onRefresh?: () => void
): {
  state: T;
  setState: React.Dispatch<React.SetStateAction<T>>;
  refresh: () => void;
} {
  const [state, setState] = useSyncedState(propValue);

  const refresh = useCallback(() => {
    if (onRefresh) {
      onRefresh();
    }
  }, [onRefresh]);

  return { state, setState, refresh };
}

/**
 * Reset a dialog's state during render: `reset` runs each time `open` becomes
 * true, and when `key` changes (by identity) while open. A re-render that
 * changes neither keeps what the user entered. `reset` may only set state.
 */
export function useResetOnOpen(open: boolean, key: unknown, reset: () => void) {
  const [seen, setSeen] = useState<{ open: boolean; key: unknown }>({ open: false, key: undefined });
  if (seen.open !== open || !Object.is(seen.key, key)) {
    setSeen({ open, key });
    if (open) reset();
  }
}

/**
 * A callback whose identity never changes but which always runs the latest
 * version of `fn`, so memoized children don't re-render for it. For event
 * handlers only, not for use while rendering.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R) {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}

// Simpler checkbox-based row selection for tables/lists
interface UseRowSelectionOptions<T> {
  items: T[]
  getItemId: (item: T) => string
}

export function useRowSelection<T>({ items, getItemId }: UseRowSelectionOptions<T>) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const toggleItem = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }, [])

  const toggleAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (prev.size === items.length) {
        return new Set()
      }
      return new Set(items.map(getItemId))
    })
  }, [items, getItemId])

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set())
  }, [])

  const setSelection = useCallback((ids: string[]) => {
    setSelectedIds(new Set(ids))
  }, [])

  const isSelected = useCallback(
    (id: string) => selectedIds.has(id),
    [selectedIds]
  )

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.has(getItemId(item))),
    [items, selectedIds, getItemId]
  )

  const allSelected = items.length > 0 && selectedIds.size === items.length
  const someSelected = selectedIds.size > 0 && selectedIds.size < items.length

  return {
    selectedIds,
    selectedItems,
    selectedCount: selectedIds.size,
    toggleItem,
    toggleAll,
    clearSelection,
    setSelection,
    isSelected,
    allSelected,
    someSelected,
  }
}
