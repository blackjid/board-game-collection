"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Dice6,
  MoreVertical,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { GameMenuItems } from "@/components/GameMenuItems";
import { cn, getRatingColor } from "@/lib/utils";
import type { GameListData } from "@/lib/game-data";
import { useGameHref } from "@/components/ShareTokenProvider";

export type SortField = "name" | "year" | "rating" | "players" | "playtime" | "weight" | "rank" | "contributor" | "inCollection";
export type SortDirection = "asc" | "desc";

export interface GameTableProps {
  games: GameListData[];
  canManage?: boolean;
  selectedIds?: Set<string>;
  onSelectGame?: (gameId: string) => void;
  sortField?: SortField;
  sortDirection?: SortDirection;
  onSort?: (field: SortField) => void;
  onToggleVisibility?: (game: GameListData) => void;
  onScrape?: (gameId: string) => void;
  onEditImages?: (game: GameListData) => void;
  onAddToList?: (gameId: string) => void;
  onRemoveFromList?: (gameId: string) => void;
  onEditContributor?: (game: GameListData) => void;
  onRemoveFromCollection?: (game: GameListData) => void;
  onDeleteGame?: (game: GameListData) => void;
  scrapingIds?: Set<string>;
  queuedIds?: Set<string>;
  showRemoveFromList?: boolean;
  hasManualLists?: boolean;
  showInCollectionColumn?: boolean; // Show "In Collection" column for list views
  showContributorEdit?: boolean; // Show "Change Contributor" menu item
}

function SortableHeader({
  label,
  field,
  currentField,
  direction,
  onSort,
  className,
}: {
  label: string;
  field: SortField;
  currentField?: SortField;
  direction?: SortDirection;
  onSort?: (field: SortField) => void;
  className?: string;
}) {
  const isActive = currentField === field;

  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("h-6 -ml-2 px-2 text-xs font-medium", className)}
      onClick={() => onSort?.(field)}
    >
      {label}
      {isActive ? (
        direction === "asc" ? (
          <ArrowUp className="size-3" />
        ) : (
          <ArrowDown className="size-3" />
        )
      ) : (
        <ArrowUpDown className="size-3 opacity-50" />
      )}
    </Button>
  );
}

export function GameTable({
  games,
  canManage = false,
  selectedIds = new Set(),
  onSelectGame,
  sortField,
  sortDirection,
  onSort,
  onToggleVisibility,
  onScrape,
  onEditImages,
  onAddToList,
  onRemoveFromList,
  onEditContributor,
  onRemoveFromCollection,
  onDeleteGame,
  scrapingIds = new Set(),
  queuedIds = new Set(),
  showRemoveFromList = false,
  hasManualLists = false,
  showInCollectionColumn = false,
  showContributorEdit = false,
}: GameTableProps) {
  const router = useRouter();
  const gameHref = useGameHref();

  const ariaSort = (field: SortField) =>
    sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : undefined;

  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[600px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent h-8">
            {canManage && onSelectGame && (
              <TableHead className="w-10 pl-4 pr-3"></TableHead>
            )}
            <TableHead className={cn("w-10", canManage ? "px-2" : "pl-4 pr-2")}></TableHead>
            <TableHead className="px-2" aria-sort={ariaSort("name")}>
              <SortableHeader
                label="Name"
                field="name"
                currentField={sortField}
                direction={sortDirection}
                onSort={onSort}
              />
            </TableHead>
            <TableHead className="w-16 px-2" aria-sort={ariaSort("year")}>
              <SortableHeader
                label="Year"
                field="year"
                currentField={sortField}
                direction={sortDirection}
                onSort={onSort}
              />
            </TableHead>
            <TableHead className="w-20 px-2" aria-sort={ariaSort("rating")}>
              <SortableHeader
                label="BGG Rating"
                field="rating"
                currentField={sortField}
                direction={sortDirection}
                onSort={onSort}
              />
            </TableHead>
            <TableHead className="w-20 px-2" aria-sort={ariaSort("players")}>
              <SortableHeader
                label="Players"
                field="players"
                currentField={sortField}
                direction={sortDirection}
                onSort={onSort}
              />
            </TableHead>
            <TableHead className="w-16 px-2" aria-sort={ariaSort("playtime")}>
              <SortableHeader
                label="Time"
                field="playtime"
                currentField={sortField}
                direction={sortDirection}
                onSort={onSort}
              />
            </TableHead>
            <TableHead className="w-16 px-2" aria-sort={ariaSort("weight")}>
              <SortableHeader
                label="Weight"
                field="weight"
                currentField={sortField}
                direction={sortDirection}
                onSort={onSort}
              />
            </TableHead>
            <TableHead className="w-20 px-2" aria-sort={ariaSort("rank")}>
              <SortableHeader
                label="BGG Rank"
                field="rank"
                currentField={sortField}
                direction={sortDirection}
                onSort={onSort}
              />
            </TableHead>
            {showContributorEdit && (
              <TableHead className="w-24 px-2" aria-sort={ariaSort("contributor")}>
                <SortableHeader
                  label="Contributor"
                  field="contributor"
                  currentField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </TableHead>
            )}
            {canManage && showInCollectionColumn && (
              <TableHead className="w-24 px-2" aria-sort={ariaSort("inCollection")}>
                <SortableHeader
                  label="In Collection"
                  field="inCollection"
                  currentField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </TableHead>
            )}
            {canManage && <TableHead className="w-8 px-1"></TableHead>}
          </TableRow>
        </TableHeader>
      <TableBody>
        {games.map((game) => {
          const imageUrl = game.selectedThumbnail || game.thumbnail || game.image || null;
          // Check if game is in primary collection (for "In Collection" column)
          const isInPrimaryCollection = game.isInPrimaryCollection ?? false;
          const isSelected = selectedIds.has(game.id);
          const ratingColor = game.rating ? getRatingColor(game.rating) : undefined;

          const playerCount =
            game.minPlayers && game.maxPlayers
              ? game.minPlayers === game.maxPlayers
                ? `${game.minPlayers}`
                : `${game.minPlayers}-${game.maxPlayers}`
              : null;

          const playtime =
            game.minPlaytime && game.maxPlaytime
              ? game.minPlaytime === game.maxPlaytime
                ? `${game.minPlaytime}`
                : `${game.minPlaytime}-${game.maxPlaytime}`
              : null;

          const menu = {
            game,
            onToggleVisibility,
            onScrape,
            onEditImages,
            onAddToList,
            onRemoveFromList,
            onEditContributor,
            onRemoveFromCollection,
            onDeleteGame,
            isScraping: scrapingIds.has(game.id),
            isInQueue: queuedIds.has(game.id),
            isPending: queuedIds.has(game.id),
            showRemoveFromList,
            hasManualLists,
            showContributorEdit,
          };

          const rowContent = (
            <TableRow
              key={game.id}
              data-state={isSelected ? "selected" : undefined}
              className={cn(
                "cursor-pointer h-10",
                isSelected && "bg-primary/5"
              )}
              onClick={(e) => {
                // If user clicked a button or link inside the row, don't navigate
                if ((e.target as HTMLElement).closest('button, a')) return;
                router.push(gameHref(game.id));
              }}
            >
              {canManage && onSelectGame && (
                <TableCell className="pl-4 pr-3 py-1" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => onSelectGame(game.id)}
                    aria-label={`Select ${game.name}`}
                  />
                </TableCell>
              )}
              <TableCell className={cn("py-1", canManage ? "px-2" : "pl-4 pr-2")}>
                <div className="w-8 h-8 rounded overflow-hidden bg-muted relative flex-shrink-0">
                  {imageUrl ? (
                    <Image
                      src={imageUrl}
                      alt=""
                      fill
                      sizes="32px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Dice6 className="size-3 text-muted-foreground" />
                    </div>
                  )}
                </div>
              </TableCell>
              <TableCell className="px-2 py-1">
                <div className="flex items-center gap-1.5 min-w-0 max-w-[14rem] sm:max-w-[20rem] 2xl:max-w-[28rem]">
                  <Link
                    href={gameHref(game.id)}
                    // A viewport of prefetches for every row is not worth it
                    prefetch={false}
                    title={game.name}
                    className="text-sm font-medium text-foreground truncate hover:underline"
                  >
                    {game.name}
                  </Link>
                  {game.isExpansion && (
                    <Badge variant="secondary" className="text-[9px] px-1 py-0 h-4 flex-shrink-0 bg-purple-600/10 dark:bg-purple-600/20 text-purple-700 dark:text-purple-300 border-purple-500/30">
                      Exp
                    </Badge>
                  )}
                  {game.previouslyOwned && (
                    <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 flex-shrink-0 text-muted-foreground">
                      Previously owned
                    </Badge>
                  )}
                  {!game.lastScraped && (
                    <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 flex-shrink-0 text-muted-foreground">
                      No details yet
                    </Badge>
                  )}
                  {/* Warning for expansions without any base game in collection */}
                  {game.isExpansion && game.expandsGames.length > 0 && !game.expandsGames.some(g => g.inCollection) && (
                    <div
                      className="flex-shrink-0"
                      title={`Works with: ${game.expandsGames.map(g => g.name).join(", ")}`}
                    >
                      <AlertTriangle className="size-3 text-warning" />
                    </div>
                  )}
                </div>
              </TableCell>
              <TableCell className="px-2 py-1 text-xs text-muted-foreground">
                {game.yearPublished || "-"}
              </TableCell>
              <TableCell className="px-2 py-1">
                {game.rating ? (
                  <span
                    className="text-xs font-semibold text-stone-950 px-1.5 py-0.5 rounded"
                    style={{ backgroundColor: ratingColor }}
                  >
                    {game.rating.toFixed(1)}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">-</span>
                )}
              </TableCell>
              <TableCell className="px-2 py-1 text-xs text-muted-foreground">
                {playerCount || "-"}
              </TableCell>
              <TableCell className="px-2 py-1 text-xs text-muted-foreground">
                {playtime ? `${playtime}m` : "-"}
              </TableCell>
              <TableCell className="px-2 py-1 text-xs text-muted-foreground">
                {game.weight ? (
                  <span
                    className="text-xs font-medium px-1.5 py-0.5 rounded bg-muted"
                    title={`Complexity: ${game.weight.toFixed(1)}/5`}
                  >
                    {game.weight.toFixed(1)}
                  </span>
                ) : (
                  <span>-</span>
                )}
              </TableCell>
              <TableCell className="px-2 py-1 text-xs text-muted-foreground">
                {game.bggRank ? `#${game.bggRank.toLocaleString()}` : "-"}
              </TableCell>
              {showContributorEdit && (
                <TableCell className="px-2 py-1 text-xs text-muted-foreground">
                  {game.contributor ? game.contributor.displayName : "-"}
                </TableCell>
              )}
              {canManage && showInCollectionColumn && (
                <TableCell className="px-2 py-1">
                  <span
                    className={cn(
                      "text-[10px] font-medium px-1.5 py-0.5 rounded",
                      isInPrimaryCollection
                        ? "bg-primary/20 text-warning"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {isInPrimaryCollection ? "Yes" : "No"}
                  </span>
                </TableCell>
              )}
              {canManage && (
                <TableCell className="px-1 py-1" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="h-6 w-6 p-0" />}>
                        <MoreVertical className="size-3.5" />
                        <span className="sr-only">Open menu</span>
                      </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <GameMenuItems {...menu} />
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              )}
            </TableRow>
          );

          // Wrap with context menu for admin
          if (canManage) {
            return (
              <ContextMenu key={game.id}>
                <ContextMenuTrigger render={rowContent} />
                <ContextMenuContent className="w-48">
                  <GameMenuItems {...menu} asContext />
                </ContextMenuContent>
              </ContextMenu>
            );
          }

          // Wrap with link for non-admin
          return rowContent;
        })}
      </TableBody>
    </Table>
    </div>
  );
}
