"use client";

import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { GameCover } from "@/components/rulebooks/GameCover";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { pageWidth } from "@/lib/page-width";
import { rulebookText, type RulebookGame } from "@/lib/rulebook-types";
import { cn } from "@/lib/utils";

function details({ rulebooks, hasHouseRules }: RulebookGame) {
  const books = rulebooks.length > 1 ? `${rulebooks.length} rulebooks` : rulebooks.length ? rulebookText(rulebooks[0]) : "";
  return [books, hasHouseRules && (books ? "house rules" : "House rules")].filter(Boolean).join(", ");
}

function GameList({ games }: { games: RulebookGame[] }) {
  return (
    <ul className="divide-y">
      {games.map((game) => {
        const text = details(game);
        return (
          <li key={game.id}>
            <Link
              href={`/ask/rulebooks/${game.id}`}
              className="group flex min-h-16 items-center gap-3.5 rounded-md py-2 focus-visible:outline-offset-0"
            >
              <GameCover image={game.image} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium group-hover:text-muted-foreground">{game.name}</span>
                {text && <span className="block text-[13px] text-muted-foreground">{text}</span>}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Which games have a rulebook, and which do not yet */
export function RulebooksClient({ games }: { games: RulebookGame[] }) {
  const ready = games.filter((game) => game.rulebooks.length > 0);
  const missing = games.filter((game) => game.rulebooks.length === 0);

  return (
    <div className="min-h-screen min-w-0 flex-1 bg-background">
      <PageHeader title="Rulebooks" width="narrow" back={{ href: "/ask", label: "Ask" }} />
      <main className={cn(pageWidth("narrow"), "pt-2 pb-14")}>
        <p className="mb-6 text-[15px] text-muted-foreground">
          {games.length
            ? "Ask answers rules questions from the rulebook. Choose a game to add its PDF."
            : "Add games to your collection first. Their rulebooks go here."}
        </p>

        {ready.length > 0 && (
          // Few at first, and what was just added should be seen
          <Collapsible defaultOpen={ready.length <= 5 || !missing.length} className="mb-6">
            <h2>
              <CollapsibleTrigger className="group/ready flex min-h-12 w-full items-center justify-between border-b text-left text-[15px] font-semibold">
                Ready
                <ChevronDown
                  className="size-4 text-muted-foreground transition-transform group-data-panel-open/ready:rotate-180"
                  aria-hidden
                />
              </CollapsibleTrigger>
            </h2>
            <CollapsibleContent>
              <GameList games={ready} />
            </CollapsibleContent>
          </Collapsible>
        )}

        {missing.length > 0 && (
          <section>
            <h2 className="flex min-h-12 items-center border-b text-[15px] font-semibold">No rulebook</h2>
            <GameList games={missing} />
          </section>
        )}
      </main>
    </div>
  );
}
