"use client";

import Image from "next/image";
import Link from "next/link";
import { Dice6 } from "lucide-react";

import { coverFade, ExpansionToggle, GameFlags, InCollectionMark } from "@/components/GameFlags";
import { PlayerTag } from "@/components/PlayerTag";
import { Rating } from "@/components/Rating";
import { useGameHref } from "@/components/ShareTokenProvider";
import { playtimeRange, type GameListData } from "@/lib/game-data";
import { cn } from "@/lib/utils";

interface GameCardProps {
  game: GameListData;
  /** Rendered width of the card, for next/image */
  sizes?: string;
  /** Expansions of it on screen: drawn as boxes stacked behind */
  expansions?: number;
  /** Grouped view: the "+n" folds and unfolds them */
  expanded?: boolean;
  onToggleExpansions?: (gameId: string) => void;
  selectedExpansions?: number;
  /** The card's menu, beside the rating */
  action?: React.ReactNode;
  /** Grouped view: what an expansion without its base game still needs */
  requires?: string[];
  isSelected?: boolean;
}

/** A box standing on the shelf, with its name and the few facts that pick it */
export function GameCard({
  game,
  sizes = "(max-width: 640px) 50vw, 240px",
  expansions = 0,
  expanded = false,
  onToggleExpansions,
  selectedExpansions,
  action,
  requires,
  isSelected = false,
}: GameCardProps) {
  const gameHref = useGameHref();
  const imageUrl = game.selectedThumbnail || game.image || game.thumbnail || null;
  const time = playtimeRange(game);

  return (
    // The name's link covers the card; what else can be clicked sits above it
    <article className="group/card relative min-w-0 print:break-inside-avoid">
      <div className="flex h-[100cqw] items-end justify-center border-b-2 border-border">
        <div
          className={cn(
            "relative flex rounded-t-[3px]",
            isSelected && "outline-3 outline-offset-2 outline-primary"
          )}
        >
          {imageUrl ? (
            <Image
              src={imageUrl}
              alt={game.name}
              width={400}
              height={400}
              sizes={sizes}
              className={cn(
                "block h-auto max-h-[calc(100cqw-8px)] w-auto max-w-[100cqw] rounded-t-[3px] print:shadow-none",
                expansions > 0
                  ? "shadow-[4px_-4px_0_-1px_color-mix(in_oklab,var(--foreground)_26%,var(--background)),8px_-8px_0_-2px_color-mix(in_oklab,var(--foreground)_15%,var(--background)),0_14px_20px_-12px_rgb(0_0_0/0.6)]"
                  : "shadow-[0_14px_20px_-12px_rgb(0_0_0/0.6)]",
                coverFade(game)
              )}
            />
          ) : (
            // No picture: a plain box lid with the name on it
            <div className="flex h-[calc(100cqw-8px)] w-[75cqw] flex-col items-center justify-center gap-3 rounded-t-[3px] border border-b-0 border-border bg-muted p-3 text-center">
              <Dice6 className="size-8 text-muted-foreground" aria-hidden />
              <span aria-hidden className="line-clamp-3 text-sm font-medium text-muted-foreground">
                {game.name}
              </span>
            </div>
          )}
          {expansions > 0 &&
            (onToggleExpansions ? (
              <ExpansionToggle
                name={game.name}
                count={expansions}
                selected={selectedExpansions}
                expanded={expanded}
                onToggle={() => onToggleExpansions(game.id)}
                className="absolute bottom-0 right-0 items-end pb-1.5 pr-1.5"
              />
            ) : (
              <span
                className="absolute bottom-1.5 right-1.5 z-10 rounded-[5px] bg-stone-950/85 px-[7px] py-0.5 text-xs font-semibold text-stone-50 print:hidden"
                title={`${expansions} expansion${expansions === 1 ? "" : "s"}`}
              >
                +{expansions}
              </span>
            ))}
        </div>
      </div>
      {/* Beside the rating; its button is wider than what is seen of it */}
      {action && <div className="absolute -right-4 top-[100cqw] z-10 print:hidden">{action}</div>}

      <div className={cn("flex items-baseline gap-1.5 pt-2.5", action && "[@media_screen]:pr-4")}>
        <h2
          className="min-w-0 flex-1 text-sm font-semibold leading-snug print:text-[8px]"
          title={game.name}
        >
          <Link
            href={gameHref(game.id)}
            className="break-words outline-none [@media_screen]:line-clamp-2 after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {game.name}
          </Link>
        </h2>
        <Rating value={game.rating} className="text-sm print:text-[7px]" />
      </div>
      {/* Players at the left edge, time at the right */}
      <div className="mt-1.5 flex items-center gap-2 whitespace-nowrap text-[13px] text-muted-foreground max-md:mt-1 print:gap-1 print:text-[7px]">
        <PlayerTag game={game} className="relative z-10 shrink-0 print:h-auto print:text-[7px]" />
        <InCollectionMark game={game} />
        {time && <span className="ml-auto min-w-0 truncate">{time} min</span>}
      </div>
      <GameFlags game={game} requires={requires} className="mt-1 print:text-[7px]" />
    </article>
  );
}
