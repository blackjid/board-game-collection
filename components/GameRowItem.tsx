"use client";

import { memo } from "react";
import Image from "next/image";
import Link from "next/link";
import { Dice6 } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { coverFade, ExpansionToggle, GameFlags, InCollectionMark } from "@/components/GameFlags";
import { GameContextMenu, GameKebab, type GameMenuProps } from "@/components/GameMenuItems";
import { PlayerTag } from "@/components/PlayerTag";
import { Rating } from "@/components/Rating";
import { useGameHref } from "@/components/ShareTokenProvider";
import { playtimeRange } from "@/lib/game-data";
import { weightWord } from "@/lib/list-view";
import { playedAgo } from "@/lib/played-ago";
import { cn } from "@/lib/utils";

export interface GameRowItemProps extends GameMenuProps {
  canManage?: boolean;
  /** Some game is selected: every checkbox stays on screen */
  selecting?: boolean;
  /** Grouped view: what an expansion without its base game still needs */
  requires?: string[];
  /** Grouped view: how many expansions are folded under it */
  expansions?: number;
  selectedExpansions?: number;
  expanded?: boolean;
  onToggleExpansions?: (gameId: string) => void;
}

export const GameRowItem = memo(function GameRowItem({
  canManage = false,
  selecting = false,
  requires,
  expansions = 0,
  selectedExpansions,
  expanded = false,
  onToggleExpansions,
  ...menu
}: GameRowItemProps) {
  const { game, isSelected = false, onSelect } = menu;
  const gameHref = useGameHref();
  const imageUrl = game.selectedThumbnail || game.thumbnail || game.image || null;
  const time = playtimeRange(game);
  const designers = game.designers.filter((name) => !/uncredited/i.test(name)).join(", ");

  // The columns appear as the list gets wider, not the window
  const row = (
    <div
      className={cn(
        "group relative flex items-center gap-4 py-2.5 md:gap-5 md:rounded-[10px] md:px-3 md:hover:bg-card print:break-inside-avoid",
        isSelected && "bg-card"
      )}
    >
      <div className="relative flex size-14 shrink-0 items-center justify-center md:size-15">
        {imageUrl ? (
          <Image src={imageUrl} alt="" fill sizes="60px" className={cn("rounded-[3px] object-contain", coverFade(game))} />
        ) : (
          <div className="flex size-full items-center justify-center rounded-md bg-muted">
            <Dice6 className="size-6 text-muted-foreground" aria-hidden />
          </div>
        )}
        {canManage && onSelect && (
          <label
            className={cn(
              "absolute -bottom-2 -left-2 z-10 flex size-10 items-center justify-center print:hidden",
              !selecting &&
                "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
            )}
          >
            <span className="flex rounded-md bg-background p-1">
              <Checkbox
                checked={isSelected}
                onCheckedChange={() => onSelect(game.id)}
                aria-label={`Select ${game.name}`}
                className="size-[18px]"
              />
            </span>
          </label>
        )}
      </div>

      <div className="min-w-0 flex-[2.2_1_0%]">
        <div className="flex items-center gap-1.5">
          <h2 className="truncate text-[15px] font-semibold print:whitespace-normal" title={game.name}>
            {/* Covers the row; the checkbox and the menu sit above it */}
            <Link
              href={gameHref(game.id)}
              // A viewport of prefetches for every row is not worth it
              prefetch={false}
              className="outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {game.name}
            </Link>
          </h2>
          <InCollectionMark game={game} />
          {expansions > 0 && onToggleExpansions && (
            <ExpansionToggle
              name={game.name}
              count={expansions}
              selected={selectedExpansions}
              expanded={expanded}
              onToggle={() => onToggleExpansions(game.id)}
              className="relative -my-2.5 shrink-0 items-center sm:-my-1.5"
            />
          )}
        </div>
        <p className="mt-0.5 hidden truncate text-[13px] text-muted-foreground @2xl:block">
          {game.yearPublished}
          {designers && <span className={cn("@7xl:hidden", game.yearPublished && "ml-2")}>{designers}</span>}
        </p>
        <PlayerTag game={game} className="relative z-10 mt-1 @2xl:hidden" />
        <GameFlags game={game} requires={requires} className="mt-1" />
      </div>

      <p className="hidden min-w-0 flex-[1.8_1_0%] truncate text-muted-foreground @7xl:block">{designers}</p>
      <div className="hidden flex-[1_1_0%] @2xl:block">
        <PlayerTag game={game} className="relative z-10" />
      </div>
      <div className="hidden flex-[1_1_0%] @2xl:block">
        <p className="text-sm">{time && `${time} min`}</p>
        <p className="text-[13px] text-muted-foreground">{weightWord(game.weight)}</p>
      </div>
      <div className="hidden flex-[0.8_1_0%] @7xl:block">
        <p className="text-sm">{game.bggRank ? game.bggRank.toLocaleString("en") : "–"}</p>
        <p className="text-[13px] text-muted-foreground">BGG rank</p>
      </div>
      {/* Play data is only sent to signed-in viewers */}
      {game.lastPlayed !== undefined && (
        <div className="hidden flex-[1_1_0%] @4xl:block">
          <p className="text-sm" suppressHydrationWarning>{playedAgo(game.lastPlayed)}</p>
          {!!game.playCount && (
            <p className="text-[13px] text-muted-foreground">
              {game.playCount} play{game.playCount === 1 ? "" : "s"}
            </p>
          )}
        </div>
      )}

      <div className="shrink-0 text-right @2xl:w-9">
        <Rating value={game.rating} className="text-base" />
        {time && <p className="text-[13px] text-muted-foreground @2xl:hidden">{time} min</p>}
      </div>

      {canManage && (
        <div className="relative z-10 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-data-popup-open:opacity-100 [@media(hover:none)]:opacity-100 print:hidden">
          <GameKebab {...menu} className="size-10 md:size-9" />
        </div>
      )}
    </div>
  );

  return canManage ? <GameContextMenu {...menu}>{row}</GameContextMenu> : row;
});
