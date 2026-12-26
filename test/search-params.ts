import { useMemo, useSyncExternalStore } from "react";

// useSearchParams as Next behaves: it follows window.history.replaceState
const listeners = new Set<() => void>();
const original = window.history.replaceState.bind(window.history);
window.history.replaceState = (...args: Parameters<History["replaceState"]>) => {
  original(...args);
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useSearchParams() {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  return useMemo(() => new URLSearchParams(search), [search]);
}

/** Start a test at a URL; call before rendering */
export const visit = (url: string) => window.history.replaceState(null, "", url);
