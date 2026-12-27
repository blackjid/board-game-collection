"use client";

import Image from "next/image";
import Link from "next/link";
import { Dice6, AlertTriangle, Brain, User, Library } from "lucide-react";
import type { GameListData } from "@/lib/game-data";

import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, getRatingColor } from "@/lib/utils";
import { useGameHref } from "@/components/ShareTokenProvider";

interface GameCardProps {
  game: GameListData;
  /** Rendered width of the card, for next/image */
  sizes?: string;
}

export function GameCard({ game, sizes = "(max-width: 640px) 50vw, 16vw" }: GameCardProps) {
  const gameHref = useGameHref();
  // Use selectedThumbnail if available, otherwise fall back to image/thumbnail
  const imageUrl = game.selectedThumbnail || game.image || game.thumbnail || null;

  // Format player count
  const playerCount = game.minPlayers && game.maxPlayers
    ? game.minPlayers === game.maxPlayers
      ? `${game.minPlayers}P`
      : `${game.minPlayers}-${game.maxPlayers}P`
    : null;

  // Format playtime
  const playtime = game.minPlaytime && game.maxPlaytime
    ? game.minPlaytime === game.maxPlaytime
      ? `${game.minPlaytime}m`
      : `${game.minPlaytime}-${game.maxPlaytime}m`
    : null;

  // Get rating color
  const ratingColor = game.rating ? getRatingColor(game.rating) : undefined;

  // Format weight/complexity (1-5 scale)
  const weightDisplay = game.weight ? game.weight.toFixed(1) : null;

  // Weight color (light to dark based on complexity)
  const getWeightColor = (weight: number): string => {
    if (weight <= 2) return "bg-emerald-700"; // Light games
    if (weight <= 3) return "bg-blue-600";     // Medium games
    if (weight <= 4) return "bg-amber-700";    // Medium-heavy games
    return "bg-red-600";                        // Heavy games
  };

  return (
    <Link href={gameHref(game.id)} className="block">
      <Card className={cn(
        "overflow-hidden flex flex-col py-0 gap-0 border-0",
        "print:shadow-none print:border-stone-300 print:break-inside-avoid",
        "hover:bg-accent hover:ring-1 hover:ring-primary/50 transition-all duration-200 cursor-pointer group"
      )}>
        {/* Game Cover Image with Blurred Background */}
        <div className="aspect-square relative overflow-hidden bg-muted">
          {imageUrl ? (
            <>
              {/* Blurred background layer - scaled up to ensure full coverage */}
              <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
                {/* Blurred beyond recognition: a 32px rendition does, no srcset needed */}
                <Image
                  src={imageUrl}
                  alt=""
                  aria-hidden="true"
                  width={32}
                  height={32}
                  className="absolute inset-0 size-full object-cover blur-3xl saturate-150 opacity-80 scale-[3]"
                />
              </div>

              {/* Subtle vignette overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-black/20" />

              {/* Main image - shown at natural aspect ratio, centered */}
              <Image
                src={imageUrl}
                alt={game.name}
                fill
                sizes={sizes}
                className="object-contain z-10 drop-shadow-lg group-hover:scale-105 transition-transform duration-300"
              />
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center p-4 bg-gradient-to-br from-muted to-muted/80">
              <div className="text-center">
                <Dice6 className="size-10 text-muted-foreground mx-auto mb-2" />
                <span className="text-muted-foreground text-xs font-medium line-clamp-2">
                  {game.name}
                </span>
              </div>
            </div>
          )}

          {/* Warning for expansions without any base game in collection */}
          {game.isExpansion && game.expandsGames.length > 0 && !game.expandsGames.some(g => g.inCollection) && (
            <div
              className="absolute bottom-2 left-2 z-20 print:hidden"
              title={`Works with: ${game.expandsGames.map(g => g.name).join(", ")}`}
            >
              <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500 text-stone-950 text-[10px] font-medium shadow-md">
                <AlertTriangle className="size-3" />
                <span className="sr-only sm:not-sr-only">Missing base</span>
              </div>
            </div>
          )}

          {/* Expansion badge - positioned top-right to avoid checkbox */}
          {game.isExpansion && (
            <Badge className="absolute top-2 right-2 z-20 bg-purple-600 hover:bg-purple-600 text-white text-[10px] font-bold px-1.5 py-0.5 border-0 print:hidden">
              EXP
            </Badge>
          )}
        </div>

        {/* Game Info - Unified layout for both screen and print */}
        <div className="p-3 print:p-1 flex flex-col flex-grow">
          <h3 className="font-semibold text-foreground text-sm print:text-[8px] leading-tight print:leading-snug line-clamp-2 print:line-clamp-none group-hover:text-primary transition-colors">
            {game.name}
          </h3>

          {game.yearPublished && (
            <p className="text-xs print:text-[7px] text-muted-foreground mt-0.5">
              {game.yearPublished}
            </p>
          )}

          <div className="flex items-center justify-start gap-1.5 print:gap-1 text-xs print:text-[7px] text-muted-foreground mt-auto pt-1.5 print:pt-0.5 flex-wrap">
            {game.rating && (
              <Badge
                className="text-stone-950 font-bold px-1.5 py-0.5 text-[10px] print:text-[6px] print:px-1 print:py-0 border-0"
                style={{ backgroundColor: ratingColor }}
              >
                {game.rating.toFixed(1)}
              </Badge>
            )}
            {weightDisplay && (
              <Badge
                className={cn(
                  "text-white font-bold px-1.5 py-0.5 text-[10px] print:text-[6px] print:px-1 print:py-0 border-0 gap-0.5",
                  getWeightColor(game.weight!)
                )}
                title={`Complexity: ${weightDisplay}/5`}
              >
                <Brain className="size-2.5" />
                {weightDisplay}
              </Badge>
            )}
            {playerCount && (
              <span>{playerCount}</span>
            )}
            {playtime && (
              <>
                <span aria-hidden="true" className="text-muted-foreground/50">•</span>
                <span>{playtime}</span>
              </>
            )}
            {/* Ownership indicator - show when game is in primary collection */}
            {game.isInPrimaryCollection && (
              <span
                title="In your collection"
                className="text-success"
              >
                <Library className="size-3" />
              </span>
            )}
          </div>
          {game.previouslyOwned && (
            <div className="mt-1">
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                Previously owned
              </Badge>
            </div>
          )}
          {!game.lastScraped && (
            <div className="mt-1 print:hidden">
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                No details yet
              </Badge>
            </div>
          )}
          {/* Contributor badge - only show when someone else contributed */}
          {game.contributor && (
            <div className="mt-1">
              <Badge
                variant="outline"
                className="text-[10px] gap-1 border-info/30 text-info"
              >
                <User className="size-2.5" />
                {game.contributor.displayName}
              </Badge>
            </div>
          )}
        </div>
      </Card>
    </Link>
  );
}
