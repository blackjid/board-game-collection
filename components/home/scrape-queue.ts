"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import type { QueueStatus } from "@/lib/scrape-queue";

export const isQueueBusy = (status: QueueStatus | null) =>
  !!status && (status.isProcessing || status.pendingCount > 0);

function createQueueStore() {
  let status: QueueStatus | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => status,
    set(next: QueueStatus) {
      status = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export type QueueStore = ReturnType<typeof createQueueStore>;

const jobIds = (status: QueueStatus | null, states: string[]) =>
  (status?.recentJobs ?? [])
    .filter((job) => states.includes(job.status))
    .map((job) => job.gameId)
    .join(",");

/** One value out of the store: re-renders only when it changes */
function useQueueValue<T>(store: QueueStore, read: (status: QueueStatus | null) => T, initial: T) {
  return useSyncExternalStore(store.subscribe, () => read(store.get()), () => initial);
}

/**
 * Follows the scrape queue (admins only). The caller re-renders only when the
 * set of queued games changes, not on every poll.
 */
export function useScrapeQueue(enabled: boolean) {
  const router = useRouter();
  const [store] = useState(createQueueStore);
  const busy = useQueueValue(store, isQueueBusy, false);
  // Keep polling until a status says there is nothing to do
  const idle = useQueueValue(store, (s) => !!s && !s.isProcessing && s.pendingCount === 0, false);
  const queued = useQueueValue(store, (s) => jobIds(s, ["pending", "processing"]), "");
  const pending = useQueueValue(store, (s) => jobIds(s, ["pending"]), "");

  // A failed poll keeps the last status: the actions that start or stop the
  // queue report their own errors.
  const refresh = useCallback(async () => {
    try {
      store.set(await apiFetch<QueueStatus>("/api/scrape-status"));
    } catch (error) {
      console.error("Failed to fetch queue status:", error);
    }
  }, [store]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    if (idle) return;
    const interval = setInterval(refresh, 2000);
    return () => clearInterval(interval);
  }, [enabled, idle, refresh]);

  // Show scraped details once the queue drains, without a reload
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) router.refresh();
    wasBusy.current = busy;
  }, [busy, router]);

  return { store, queued, pending, refresh };
}
