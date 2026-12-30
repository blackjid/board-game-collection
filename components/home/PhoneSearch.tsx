"use client";

import { useEffect, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";

/** How much of the window the on-screen keyboard covers: fixed elements stay under it */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const measure = () =>
      // Zoomed in, the difference is not the keyboard
      setInset(viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, []);
  return inset;
}

interface PhoneSearchProps {
  query: string;
  /** How many games the search leaves */
  matches: number;
  onQuery: (query: string) => void;
  /** The field is there, in place of the bar */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  input: RefObject<HTMLInputElement | null>;
  button: RefObject<HTMLButtonElement | null>;
}

/** Search on a phone: a round button beside the tab bar, which the field replaces */
export function PhoneSearch({ open, onOpen, input, button, ...field }: PhoneSearchProps) {
  if (open) return <SearchField input={input} {...field} />;
  return (
    <Button
      ref={button}
      data-bar-button
      variant="ghost"
      aria-label="Open search"
      // Above the fade under the tab bar
      className="glass fixed right-4 bottom-(--bar-gap) z-41 size-(--bar-height) rounded-full p-0 md:hidden print:hidden"
      onClick={() => {
        // Focused within the tap, or a phone opens no keyboard
        flushSync(onOpen);
        input.current?.focus();
      }}
    >
      <Search className="size-5" />
    </Button>
  );
}

function SearchField({ query, matches, onQuery, onClose, input }: Pick<PhoneSearchProps, "query" | "matches" | "onQuery" | "onClose" | "input">) {
  const keyboard = useKeyboardInset();
  return (
    <div
      role="search"
      data-phone-search
      style={keyboard ? { bottom: keyboard + 8 } : undefined}
      className="glass fixed inset-x-4 bottom-(--bar-gap) z-40 flex h-(--bar-height) items-center gap-2.5 rounded-full pr-2 pl-5 has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring md:hidden print:hidden"
    >
      <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <input
        ref={input}
        type="text"
        enterKeyHint="search"
        aria-label="Search games"
        placeholder="Search games..."
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          // The results are there already: put the keyboard away
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        className="h-full min-w-0 flex-1 bg-transparent text-base outline-none! placeholder:text-muted-foreground"
      />
      {/* Always there, so that a screen reader hears it change */}
      <span role="status" className="shrink-0 text-sm text-muted-foreground tabular-nums">
        {query.trim() !== "" && (matches === 0 ? "No games" : `${matches} game${matches === 1 ? "" : "s"}`)}
      </span>
      <Button
        variant="ghost"
        className="-ml-1.5 size-11 rounded-full p-0"
        aria-label={query ? "Clear search" : "Close search"}
        onClick={onClose}
      >
        <X className="size-5" />
      </Button>
    </div>
  );
}
