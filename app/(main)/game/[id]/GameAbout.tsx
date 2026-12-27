"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { GameData } from "@/lib/game-data";
import { cn } from "@/lib/utils";

const heading = "mb-3 text-lg font-semibold tracking-tight";
const toggle = "-ml-3 mt-1 h-10 md:h-9 print:hidden";

/** Description, mechanics and categories */
export function GameAbout({ game, canFilterHome }: { game: GameData; canFilterHome: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const description = game.description;
  const text = useRef<HTMLParagraphElement>(null);
  // Offer "Read more" only when lines are cut, which depends on the width
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const element = text.current;
    if (!element || expanded) return;
    const observer = new ResizeObserver(() => setCut(element.scrollHeight > element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [description, expanded]);

  return (
    <>
      {description && (
        <section>
          <h2 className={heading}>About</h2>
          <p
            ref={text}
            className={cn(
              "whitespace-pre-line break-words text-[15px] leading-relaxed text-muted-foreground",
              !expanded && "line-clamp-6 print:line-clamp-none"
            )}
          >
            {description}
          </p>
          {(cut || expanded) && (
            <Button variant="ghost" className={toggle} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? "Read less" : "Read more"}
            </Button>
          )}
        </section>
      )}
      <Terms title="Mechanics" param="mechanic" terms={game.mechanics} link={canFilterHome} />
      <Terms title="Categories" param="category" terms={game.categories} link={canFilterHome} />
    </>
  );
}

const SHOWN = 6;

function Terms({ title, param, terms, link }: { title: string; param: string; terms: string[]; link: boolean }) {
  const [all, setAll] = useState(false);
  if (terms.length === 0) return null;

  return (
    <section>
      <h2 className={heading}>{title}</h2>
      <ul className="text-[15px] leading-7 text-muted-foreground">
        {/* The comma goes before, so a cut list does not end in one */}
        {terms.map((term, i) => (
          <li key={term} className={cn("inline", !all && i >= SHOWN && "hidden print:inline")}>
            {i > 0 && ", "}
            {link ? (
              <Link href={`/?${param}=${encodeURIComponent(term)}`} className="hover:underline">
                {term}
              </Link>
            ) : (
              <span>{term}</span>
            )}
          </li>
        ))}
      </ul>
      {terms.length > SHOWN && (
        <Button variant="ghost" className={toggle} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `And ${terms.length - SHOWN} more`}
        </Button>
      )}
    </section>
  );
}
