"use client";

import { useLayoutEffect, useState, useSyncExternalStore, type MouseEvent } from "react";
import { usePathname } from "next/navigation";

export interface BackTarget {
  href: string;
  label: string;
}

const SECTIONS: Record<string, string> = {
  "/": "Games",
  "/plays": "Plays",
  "/stats": "Statistics",
  "/stats/review": "Year in review",
  "/ask": "Ask",
  "/ask/rulebooks": "Rulebooks",
};

/** The parts of the Navigation API used here; older browsers have none of it */
interface HistoryEntry {
  key: string;
  /** Changes when the entry is replaced; the key does not */
  id: string;
  url: string | null;
  index: number;
}
interface NavigationApi {
  currentEntry: HistoryEntry | null;
  entries(): HistoryEntry[];
  traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> };
}
const navigationApi = () => (window as { navigation?: NavigationApi }).navigation;

// Visits to pages that were deleted or renamed since
const gone = new Set<string>();
const listeners = new Set<() => void>();
const onGone = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Call when a page is deleted or gets another address: no back link leads there any more */
export function markGone(path: string) {
  for (const { id, url } of navigationApi()?.entries() ?? []) {
    if (url && new URL(url).pathname === path) gone.add(id);
  }
  listeners.forEach((listener) => listener());
}

/** The last page of the app visited before this one, `within` this part of the app left out */
function previousPage(pathname: string, within: RegExp | undefined, up: string) {
  const api = navigationApi();
  const current = api?.currentEntry;
  if (!api || !current) return null;
  const before = api.entries().slice(0, current.index).reverse();
  for (const { key, id, url } of before) {
    if (!url || gone.has(id)) continue;
    const { pathname: path, search } = new URL(url);
    // One level up, though it belongs to the pages back leaves
    if (path + search === up && url !== current.url) return { key, path, href: up };
    if (path === pathname || path === "/login" || within?.test(path)) continue;
    return { key, path, href: path + search };
  }
  return null;
}

/**
 * The way back from a page: to the page the reader came from, as they left it,
 * and to `fallback` when they came from outside the app. Spread the result's
 * `href` and `onClick` on a link; elsewhere call `go()`, false when only the
 * fallback `href` is left to open.
 *
 * `within` names pages that belong together, such as the settings: back leaves
 * all of them, except to the `fallback` if it is one of them.
 */
export function useBack(fallback: BackTarget, within?: RegExp) {
  const pathname = usePathname();
  const [previous, setPrevious] = useState<ReturnType<typeof previousPage>>(null);

  const goneCount = useSyncExternalStore(onGone, () => gone.size, () => 0);

  // The history only has this page once it is on screen; before the first paint,
  // so the label does not change under the reader
  const pattern = within?.source;
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the committed page is in the history
    setPrevious(previousPage(pathname, pattern ? new RegExp(pattern) : undefined, fallback.href));
  }, [pathname, pattern, fallback.href, goneCount]);

  if (!previous) return { ...fallback, onClick: undefined, go: () => false };

  const label =
    previous.path === fallback.href.split("?")[0] ? fallback.label : (SECTIONS[previous.path] ?? "Back");
  // Through the history, so the page is as it was left: scroll, filters, loaded rows
  const go = () => {
    const api = navigationApi();
    if (!api?.entries().some((entry) => entry.key === previous.key)) return false;
    const { committed, finished } = api.traverseTo(previous.key);
    // Both reject when another navigation takes over
    committed.catch(() => {});
    finished.catch(() => {});
    return true;
  };
  return {
    href: previous.href,
    label,
    go,
    onClick: (event: MouseEvent) => {
      // A new tab or window is an ordinary link
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      if (go()) event.preventDefault();
    },
  };
}
