"use client";

import {
  Archive,
  CheckSquare,
  ExternalLink,
  HandHelping,
  History,
  ImageIcon,
  Library,
  ListPlus,
  MoreVertical,
  RefreshCw,
  Trash2,
  Undo2,
  User,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import { isOwned, type GameListData } from "@/lib/game-data";

export interface GameMenuProps {
  game: GameListData;
  onSelect?: (gameId: string) => void;
  isSelected?: boolean;
  onLogPlay?: (game: GameListData) => void;
  onToggleVisibility?: (game: GameListData) => void;
  onScrape?: (gameId: string) => void;
  onEditImages?: (game: GameListData) => void;
  onAddToList?: (gameId: string) => void;
  onRemoveFromList?: (gameId: string) => void;
  onEditContributor?: (game: GameListData) => void;
  /** For owned games: who has it, or that it is back */
  onLend?: (game: GameListData) => void;
  onReturn?: (game: GameListData) => void;
  /** Home page only: take an owned game out of the main collection */
  onRemoveFromCollection?: (game: GameListData) => void;
  /** Home page only: erase a game with its plays */
  onDeleteGame?: (game: GameListData) => void;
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
  onSelect,
  isSelected = false,
  onLogPlay,
  onToggleVisibility,
  onScrape,
  onEditImages,
  onAddToList,
  onRemoveFromList,
  onEditContributor,
  onLend,
  onReturn,
  onRemoveFromCollection,
  onDeleteGame,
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
      {onLogPlay && (
        <Item onClick={() => onLogPlay(game)} className="gap-2">
          <History className="size-4" />
          Log a play
        </Item>
      )}

      {onSelect && (
        <Item onClick={() => onSelect(game.id)} className="gap-2">
          <CheckSquare className="size-4" />
          {isSelected ? "Deselect" : "Select"}
        </Item>
      )}

      {onToggleVisibility && !isVisible && (
        <Item onClick={() => onToggleVisibility(game)} className="gap-2">
          <Library className="size-4" />
          Add to collection
        </Item>
      )}

      {hasManualLists && onAddToList && (
        <Item onClick={() => onAddToList(game.id)} className="gap-2">
          <ListPlus className="size-4" />
          Add to list
        </Item>
      )}

      {onReturn && game.lentTo ? (
        <Item onClick={() => onReturn(game)} className="gap-2">
          <Undo2 className="size-4" />
          Mark as returned
        </Item>
      ) : (
        onLend &&
        isOwned(game) && (
          <Item onClick={() => onLend(game)} className="gap-2">
            <HandHelping className="size-4" />
            Lend
          </Item>
        )
      )}

      {onEditImages && (
        <Item onClick={() => onEditImages(game)} disabled={!game.lastScraped} className="gap-2">
          <ImageIcon className="size-4" />
          Change cover
        </Item>
      )}

      {onScrape && (
        <Item onClick={() => onScrape(game.id)} disabled={isScraping || isInQueue} className="gap-2">
          <RefreshCw className={cn("size-4", isScraping && "animate-spin")} />
          {isScraping ? "Refreshing..." : isPending ? "Queued" : "Refresh details"}
        </Item>
      )}

      {showContributorEdit && onEditContributor && (
        <Item onClick={() => onEditContributor(game)} className="gap-2">
          <User className="size-4" />
          Change contributor
        </Item>
      )}

      <Item
        onClick={() => window.open(`https://boardgamegeek.com/boardgame/${game.id}`, "_blank")}
        className="gap-2"
      >
        <ExternalLink className="size-4" />
        View on BoardGameGeek
      </Item>

      {showRemoveFromList && onRemoveFromList && (
        <>
          <Separator />
          <Item
            onClick={() => onRemoveFromList(game.id)}
            className="gap-2 text-destructive focus:text-destructive"
          >
            <Trash2 className="size-4" />
            Remove from list
          </Item>
        </>
      )}

      {((onRemoveFromCollection && !game.previouslyOwned) || onDeleteGame) && <Separator />}

      {onRemoveFromCollection && !game.previouslyOwned && (
        <Item onClick={() => onRemoveFromCollection(game)} className="gap-2">
          <Archive className="size-4" />
          Remove from collection
        </Item>
      )}

      {onDeleteGame && (
        <Item
          onClick={() => onDeleteGame(game)}
          className="gap-2 text-destructive focus:text-destructive"
        >
          <Trash2 className="size-4" />
          Delete game
        </Item>
      )}
    </>
  );
}

/** The kebab button with a game's actions */
export function GameKebab({
  className,
  variant = "ghost",
  ...menu
}: GameMenuProps & { className?: string; variant?: "ghost" | "secondary" }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant={variant} size="sm" className={cn("size-8 p-0", className)} onClick={(e) => e.stopPropagation()} />}>
          <MoreVertical className="size-4" />
          <span className="sr-only">Open menu</span>
        </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 max-md:w-66">
        <GameMenuItems {...menu} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The same actions on right-click or long press of `children`, one element */
export function GameContextMenu({ children, ...menu }: GameMenuProps & { children: React.ReactElement }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={children} />
      <ContextMenuContent className="w-56 max-md:w-66">
        <GameMenuItems {...menu} asContext />
      </ContextMenuContent>
    </ContextMenu>
  );
}
