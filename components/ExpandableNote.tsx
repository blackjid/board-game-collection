"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** The notes of a play, two lines of them: a tap shows the rest, if there is any */
export function ExpandableNote({ children, className }: { children: string; className?: string }) {
  const text = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const node = text.current;
    // Open, nothing is cut: what was found before still holds
    if (!node || open) return;
    // Becoming a button makes a new node: the old one measures 0, which says nothing
    const measure = () => node.isConnected && setCut(node.scrollHeight > node.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, children, cut]);

  const note = (
    <span ref={text} className={open ? "block whitespace-pre-line" : "line-clamp-2"}>
      {children}
    </span>
  );
  if (!cut) return <div className={className}>{note}</div>;
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className={cn(
        "block w-full cursor-pointer rounded-sm text-left outline-ring select-text focus-visible:outline-2",
        className
      )}
    >
      {note}
      <span aria-hidden className="font-medium text-foreground print:hidden">
        {open ? "Less" : "More"}
      </span>
    </button>
  );
}
