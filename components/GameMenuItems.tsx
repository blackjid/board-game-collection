"use client";

import { Eye, ExternalLink, FolderPlus, ImageIcon, RefreshCw, Trash2, User } from "lucide-react";

import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import type { GameListData } from "@/lib/game-data";

export interface GameMenuProps {
  game: GameListData;
  onToggleVisibility?: (game: GameListData) => void;
  onScrape?: (gameId: string) => void;
  onEditImages?: (game: GameListData) => void;
  onAddToList?: (gameId: string) => void;
  onRemoveFromList?: (gameId: string) => void;
  onEditContributor?: (game: GameListData) => void;
  isScraping?: boolean;
  isInQueue?: boolean;
  isPending?: boolean;
  showRemoveFromList?: boolean;
  hasManualLists?: boolean;
  /** Whether to show contributor editing option (for manual lists only) */
  showContributorEdit?: boolean;
}

/** A game row's actions, for its kebab menu or, `asContext`, its right-click menu */
export function GameMenuItems({
  asContext = false,
  game,
  onToggleVisibility,
  onScrape,
  onEditImages,
  onAddToList,
  onRemoveFromList,
  onEditContributor,
  isScraping = false,
  isInQueue = false,
  isPending = false,
  showRemoveFromList = false,
  hasManualLists = false,
  showContributorEdit = false,
}: GameMenuProps & { asContext?: boolean }) {
  const Item = asContext ? ContextMenuItem : DropdownMenuItem;
  const Separator = asContext ? ContextMenuSeparator : DropdownMenuSeparator;
  // In a collection
  const isVisible = game.collections && game.collections.length > 0;

  return (
    <>
      {onToggleVisibility && !isVisible && (
        <Item onClick={() => onToggleVisibility(game)} className="gap-2">
          <Eye className="size-4" />
          Show in Collection
        </Item>
      )}

      {onScrape && (
        <Item onClick={() => onScrape(game.id)} disabled={isScraping || isInQueue} className="gap-2">
          <RefreshCw className={cn("size-4", isScraping && "animate-spin")} />
          {isScraping ? "Scraping..." : isPending ? "Queued" : "Scrape Details"}
        </Item>
      )}

      {onEditImages && (
        <Item onClick={() => onEditImages(game)} disabled={!game.lastScraped} className="gap-2">
          <ImageIcon className="size-4" />
          Edit Images
        </Item>
      )}

      {hasManualLists && onAddToList && (
        <Item onClick={() => onAddToList(game.id)} className="gap-2">
          <FolderPlus className="size-4" />
          Add to List
        </Item>
      )}

      {showContributorEdit && onEditContributor && (
        <Item onClick={() => onEditContributor(game)} className="gap-2">
          <User className="size-4" />
          Change Contributor
        </Item>
      )}

      {showRemoveFromList && onRemoveFromList && (
        <>
          <Separator />
          <Item
            onClick={() => onRemoveFromList(game.id)}
            className="gap-2 text-destructive focus:text-destructive"
          >
            <Trash2 className="size-4" />
            Remove from List
          </Item>
        </>
      )}

      <Separator />

      <Item
        onClick={() => window.open(`https://boardgamegeek.com/boardgame/${game.id}`, "_blank")}
        className="gap-2"
      >
        <ExternalLink className="size-4" />
        View on BGG
      </Item>
    </>
  );
}
