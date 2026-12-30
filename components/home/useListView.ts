"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useStableCallback } from "@/lib/hooks";
import { listViewQuery, parseListView, type ListView, type ViewOptions } from "@/lib/list-view";

const SEARCH_DELAY_MS = 250;

/**
 * The view of a game list, held in the URL. Changes go through the history API,
 * which Next follows without asking the server for anything.
 */
export function useListView({
  canSeePlays,
  isAutomatic,
  canFilterPrevious = false,
  canFilterLent = false,
}: ViewOptions) {
  // Required: a filter left out here could be ticked, and nothing would happen
  const options = useMemo<Required<ViewOptions>>(
    () => ({ canSeePlays, isAutomatic, canFilterPrevious, canFilterLent }),
    [canSeePlays, isAutomatic, canFilterPrevious, canFilterLent]
  );
  const query = useSearchParams().toString();
  const view = useMemo(() => parseListView(new URLSearchParams(query), options), [query, options]);

  const write = useStableCallback((patch: Partial<ListView>) => {
    // Read the address bar, not the render: it is never stale
    const current = new URLSearchParams(window.location.search);
    const next = { ...parseListView(current, options), ...patch };
    window.history.replaceState(
      null,
      "",
      window.location.pathname + listViewQuery(current, next, options)
    );
  });

  // The search box filters as you type; the URL follows once you pause
  const [search, setSearch] = useState({ text: view.q, inUrl: view.q, written: view.q });
  if (view.q !== search.inUrl) {
    // Our own write arriving keeps what has been typed since; any other change wins
    const text = view.q === search.written ? search.text : view.q;
    setSearch({ text, inUrl: view.q, written: view.q });
  }
  const { text } = search;
  useEffect(() => {
    if (text === view.q) return;
    // Next drops a navigation still in flight when the history is replaced, so a
    // click (Enter on a link is one too) writes first: capture runs before it
    const flush = () => {
      cancel();
      setSearch((s) => ({ ...s, written: text }));
      write({ q: text });
    };
    const cancel = () => {
      clearTimeout(timer);
      document.removeEventListener("click", flush, true);
    };
    const timer = setTimeout(flush, SEARCH_DELAY_MS);
    document.addEventListener("click", flush, true);
    return cancel;
  }, [text, view.q, write]);

  const update = (patch: Partial<ListView>) => {
    if (patch.q !== undefined) {
      const q = patch.q;
      setSearch((s) => ({ ...s, text: q, written: q }));
    }
    // Anything else takes what is in the box along
    write({ q: text, ...patch });
  };

  return {
    view: useMemo(() => ({ ...view, q: text }), [view, text]),
    update,
    setQuery: (q: string) => setSearch((s) => ({ ...s, text: q })),
  };
}
