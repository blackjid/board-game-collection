"use client";

import { useEffect } from "react";

// Every key pressed on these belongs to them
const OWN_KEYS =
  "input, select, textarea, [contenteditable], [role=switch], [role=dialog], [role=alertdialog]";

/** Keyboard shortcuts for the card deck, keyed by KeyboardEvent.key */
export function usePickerKeys(active: boolean, actions: Record<string, () => void>) {
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // A held key is one vote
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as Partial<Element>;
      if (target.closest?.(OWN_KEYS)) return;
      // These press the focused button or link; the arrows stay ours
      if ((event.key === " " || event.key === "Enter") && target.closest?.("a, button")) return;
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, actions]);
}
