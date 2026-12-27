"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Dice6 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGameHref } from "@/components/ShareTokenProvider";
import type { GameData } from "@/lib/game-data";
import { cn } from "@/lib/utils";

const SHOWN = 5;

/** Expansions or base games as covers on a shelf, the ones held first */
export function RelatedGames({
  title,
  games,
  missing = "Not in your collection",
  missingClass = "text-muted-foreground",
}: {
  title: string;
  games: GameData["expansions"];
  /** Said under a game no list holds */
  missing?: string;
  missingClass?: string;
}) {
  const gameHref = useGameHref();
  const [all, setAll] = useState(false);
  if (games.length === 0) return null;
  const sorted = [...games].sort((a, b) => Number(b.inCollection) - Number(a.inCollection));

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">
          {title}
          {games.length > 1 && <span className="font-normal text-muted-foreground"> {games.length}</span>}
        </h2>
        {games.length > SHOWN && (
          <Button
            variant="ghost"
            className="-my-2 -mr-3 h-10 md:h-9 print:hidden"
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? "Show fewer" : `Show all ${games.length}`}
          </Button>
        )}
      </div>
      <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] sm:gap-x-5">
        {sorted.map((game, i) => (
          <li key={game.id} className={cn(!all && i >= SHOWN && "hidden print:block")}>
            <Link href={gameHref(game.id)} className="group block rounded-sm">
              <div className="flex h-32 items-end justify-center border-b-2 border-border">
                {game.thumbnail ? (
                  <Image
                    src={game.thumbnail}
                    alt=""
                    width={240}
                    height={240}
                    sizes="128px"
                    className="h-auto max-h-full w-auto max-w-full rounded-t-[3px]"
                  />
                ) : (
                  <Dice6 className="mb-4 size-8 text-muted-foreground" aria-hidden />
                )}
              </div>
              <span title={game.name} className="mt-2 line-clamp-3 break-words text-[13px] group-hover:underline">
                {game.name}
              </span>
              {!game.inCollection && <span className={cn("block text-xs", missingClass)}>{missing}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
