"use client";

import { memo } from "react";
import Image from "next/image";
import Link from "next/link";
import { Dice6, CheckCircle, AlertTriangle, User, Library } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { GameContextMenu, GameKebab, type GameMenuProps } from "@/components/GameMenuItems";
import { cn, getRatingColor } from "@/lib/utils";
import { useGameHref } from "@/components/ShareTokenProvider";

export interface GameRowItemProps extends GameMenuProps {
  canManage?: boolean;
  isSelected?: boolean;
  onSelect?: (gameId: string) => void;
}

export const GameRowItem = memo(function GameRowItem({
  canManage = false,
  isSelected = false,
  onSelect,
  ...menu
}: GameRowItemProps) {
  const { game } = menu;
  const gameHref = useGameHref();
  const imageUrl = game.selectedThumbnail || game.thumbnail || game.image || null;
  const ratingColor = game.rating ? getRatingColor(game.rating) : undefined;

  // Check if game is visible (in a collection)
  const isVisible = game.collections && game.collections.length > 0;

  const rowContent = (
    <div
      className={cn(
        "p-3 sm:p-4 flex items-center gap-3 sm:gap-4 hover:bg-muted/50 transition-colors",
        isSelected && "bg-primary/5",
        !canManage && "cursor-pointer"
      )}
    >
      {/* Selection checkbox - admin only */}
      {canManage && onSelect && (
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onSelect(game.id)}
          aria-label={`Select ${game.name}`}
          onClick={(e) => e.stopPropagation()}
        />
      )}

      {/* Thumbnail */}
      <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-lg overflow-hidden bg-muted flex-shrink-0 relative">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt=""
            fill
            sizes="64px"
            className="object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Dice6 className="size-6 text-muted-foreground" />
          </div>
        )}
      </div>

      {/* Game info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h4 className="font-medium text-foreground truncate text-sm sm:text-base">
            {/* Non-admins get the whole row as a link instead */}
            {canManage ? (
              <Link
                href={`/game/${game.id}`}
                className="hover:underline focus-visible:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {game.name}
              </Link>
            ) : (
              game.name
            )}
          </h4>
          {game.isExpansion && (
            <Badge variant="secondary" className="text-[10px] sm:text-xs bg-purple-600/10 dark:bg-purple-600/20 text-purple-700 dark:text-purple-300 border-purple-500/30">
              Exp
            </Badge>
          )}
          {/* Warning for expansions without any base game in collection */}
          {game.isExpansion && game.expandsGames.length > 0 && !game.expandsGames.some(g => g.inCollection) && (
            <div 
              className="flex items-center gap-1 text-warning"
              title={`Works with: ${game.expandsGames.map(g => g.name).join(", ")}`}
            >
              <AlertTriangle className="size-3" />
              <span className="sr-only sm:not-sr-only text-[10px]">Missing base</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm text-muted-foreground mt-0.5 sm:mt-1 flex-wrap">
          {game.yearPublished && <span>{game.yearPublished}</span>}
          {game.previouslyOwned && (
            <Badge variant="outline" className="text-[10px] sm:text-xs text-muted-foreground">
              Previously owned
            </Badge>
          )}
          {!game.lastScraped && (
            <Badge variant="outline" className="text-[10px] sm:text-xs text-muted-foreground">
              No details yet
            </Badge>
          )}
          {game.lastScraped && (
            <span title="Has details">
              <CheckCircle className="size-3 text-success" />
            </span>
          )}
          {game.rating && (
            <Badge
              className="text-stone-950 font-bold px-1.5 py-0 text-[10px] border-0"
              style={{ backgroundColor: ratingColor }}
            >
              ★ {game.rating.toFixed(1)}
            </Badge>
          )}
          {/* Contributor badge - only show when someone else contributed */}
          {game.contributor && (
            <Badge
              variant="outline"
              className="text-[10px] sm:text-xs gap-1 border-info/30 text-info"
            >
              <User className="size-3" />
              {game.contributor.displayName}
            </Badge>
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
      </div>

      {/* Status and actions */}
      <div className="flex items-center gap-2">
        {/* Status badge - admin only */}
        {canManage && !game.previouslyOwned && (
          <>
            <Badge
              variant={isVisible ? "default" : "secondary"}
              className={cn(
                "text-xs hidden sm:flex",
                isVisible && "bg-primary/20 text-warning hover:bg-primary/30"
              )}
            >
              {isVisible ? "Visible" : "Hidden"}
            </Badge>

            {/* Mobile status dot */}
            <div
              className={cn(
                "size-2 rounded-full sm:hidden",
                isVisible ? "bg-primary" : "bg-muted-foreground"
              )}
              title={isVisible ? "Visible" : "Hidden"}
            />
          </>
        )}

        {/* Actions dropdown - admin only */}
        {canManage && <GameKebab {...menu} />}
      </div>
    </div>
  );

  // Wrap with context menu for admin, link for non-admin
  if (canManage) {
    return (
      <GameContextMenu {...menu}>
        <div className="cursor-default">{rowContent}</div>
      </GameContextMenu>
    );
  }

  return (
    <Link href={gameHref(game.id)} className="block">
      {rowContent}
    </Link>
  );
});
