"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Dice6,
  MoreVertical,
  Eye,
  RefreshCw,
  ImageIcon,
  FolderPlus,
  Trash2,
  ExternalLink,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  UserPen,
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
import { cn, getRatingColor } from "@/lib/utils";
import type { GameListData } from "@/lib/game-data";
import { useGameHref } from "@/components/ShareTokenProvider";

export type SortField = "name" | "year" | "rating" | "players" | "playtime" | "weight" | "rank" | "contributor" | "inCollection";
export type SortDirection = "asc" | "desc";

export interface GameTableProps {
  games: GameListData[];
  isAdmin?: boolean;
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
  isAdmin = false,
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
  scrapingIds = new Set(),
  queuedIds = new Set(),
  showRemoveFromList = false,
  hasManualLists = false,
  showInCollectionColumn = false,
  showContributorEdit = false,
}: GameTableProps) {
  const router = useRouter();
  const gameHref = useGameHref();

  // Render dropdown menu items
  const renderDropdownItems = (game: GameListData) => {
    const isVisible = game.collections && game.collections.length > 0;
    const isScraping = scrapingIds.has(game.id);
    const isQueued = queuedIds.has(game.id);

    return (
      <>
        {onToggleVisibility && !isVisible && (
          <DropdownMenuItem onClick={() => onToggleVisibility(game)} className="gap-2">
            <Eye className="size-4" />
            Show in Collection
          </DropdownMenuItem>
        )}

        {onScrape && (
          <DropdownMenuItem
            onClick={() => onScrape(game.id)}
            disabled={isScraping || isQueued}
            className="gap-2"
          >
            <RefreshCw className={cn("size-4", isScraping && "animate-spin")} />
            {isScraping ? "Scraping..." : isQueued ? "Queued" : "Scrape Details"}
          </DropdownMenuItem>
        )}

        {onEditImages && (
          <DropdownMenuItem
            onClick={() => onEditImages(game)}
            disabled={!game.lastScraped}
            className="gap-2"
          >
            <ImageIcon className="size-4" />
            Edit Images
          </DropdownMenuItem>
        )}

        {hasManualLists && onAddToList && (
          <DropdownMenuItem onClick={() => onAddToList(game.id)} className="gap-2">
            <FolderPlus className="size-4" />
            Add to List
          </DropdownMenuItem>
        )}

        {showContributorEdit && onEditContributor && (
          <DropdownMenuItem onClick={() => onEditContributor(game)} className="gap-2">
            <UserPen className="size-4" />
            Change Contributor
          </DropdownMenuItem>
        )}

        {showRemoveFromList && onRemoveFromList && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onRemoveFromList(game.id)}
              className="gap-2 text-destructive focus:text-destructive"
            >
              <Trash2 className="size-4" />
              Remove from List
            </DropdownMenuItem>
          </>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={() => window.open(`https://boardgamegeek.com/boardgame/${game.id}`, "_blank")}
          className="gap-2"
        >
          <ExternalLink className="size-4" />
          View on BGG
        </DropdownMenuItem>
      </>
    );
  };

  // Render context menu items
  const renderContextItems = (game: GameListData) => {
    const isVisible = game.collections && game.collections.length > 0;
    const isScraping = scrapingIds.has(game.id);
    const isQueued = queuedIds.has(game.id);

    return (
      <>
        {onToggleVisibility && !isVisible && (
          <ContextMenuItem onClick={() => onToggleVisibility(game)} className="gap-2">
            <Eye className="size-4" />
            Show in Collection
          </ContextMenuItem>
        )}

        {onScrape && (
          <ContextMenuItem
            onClick={() => onScrape(game.id)}
            disabled={isScraping || isQueued}
            className="gap-2"
          >
            <RefreshCw className={cn("size-4", isScraping && "animate-spin")} />
            {isScraping ? "Scraping..." : isQueued ? "Queued" : "Scrape Details"}
          </ContextMenuItem>
        )}

        {onEditImages && (
          <ContextMenuItem
            onClick={() => onEditImages(game)}
            disabled={!game.lastScraped}
            className="gap-2"
          >
            <ImageIcon className="size-4" />
            Edit Images
          </ContextMenuItem>
        )}

        {hasManualLists && onAddToList && (
          <ContextMenuItem onClick={() => onAddToList(game.id)} className="gap-2">
            <FolderPlus className="size-4" />
            Add to List
          </ContextMenuItem>
        )}

        {showContributorEdit && onEditContributor && (
          <ContextMenuItem onClick={() => onEditContributor(game)} className="gap-2">
            <UserPen className="size-4" />
            Change Contributor
          </ContextMenuItem>
        )}

        {showRemoveFromList && onRemoveFromList && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() => onRemoveFromList(game.id)}
              className="gap-2 text-destructive focus:text-destructive"
            >
              <Trash2 className="size-4" />
              Remove from List
            </ContextMenuItem>
          </>
        )}

        <ContextMenuSeparator />

        <ContextMenuItem
          onClick={() => window.open(`https://boardgamegeek.com/boardgame/${game.id}`, "_blank")}
          className="gap-2"
        >
          <ExternalLink className="size-4" />
          View on BGG
        </ContextMenuItem>
      </>
    );
  };

  const ariaSort = (field: SortField) =>
    sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : undefined;

  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[600px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent h-8">
            {isAdmin && onSelectGame && (
              <TableHead className="w-10 pl-4 pr-3"></TableHead>
            )}
            <TableHead className={cn("w-10", isAdmin ? "px-2" : "pl-4 pr-2")}></TableHead>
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
            {isAdmin && showInCollectionColumn && (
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
            {isAdmin && <TableHead className="w-8 px-1"></TableHead>}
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
              {isAdmin && onSelectGame && (
                <TableCell className="pl-4 pr-3 py-1" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => onSelectGame(game.id)}
                    aria-label={`Select ${game.name}`}
                  />
                </TableCell>
              )}
              <TableCell className={cn("py-1", isAdmin ? "px-2" : "pl-4 pr-2")}>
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
                <div className="flex items-center gap-1.5 min-w-0">
                  <Link
                    href={gameHref(game.id)}
                    // A viewport of prefetches for every row is not worth it
                    prefetch={false}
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
              {isAdmin && showInCollectionColumn && (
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
              {isAdmin && (
                <TableCell className="px-1 py-1" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                        <MoreVertical className="size-3.5" />
                        <span className="sr-only">Open menu</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      {renderDropdownItems(game)}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              )}
            </TableRow>
          );

          // Wrap with context menu for admin
          if (isAdmin) {
            return (
              <ContextMenu key={game.id}>
                <ContextMenuTrigger asChild>{rowContent}</ContextMenuTrigger>
                <ContextMenuContent className="w-48">
                  {renderContextItems(game)}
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
