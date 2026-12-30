"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Dice6, MoreVertical } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { coverFade, GameFlags } from "@/components/GameFlags";
import { GameMenuItems } from "@/components/GameMenuItems";
import { PlayerTag } from "@/components/PlayerTag";
import { Rating } from "@/components/Rating";
import { useGameHref } from "@/components/ShareTokenProvider";
import { playtimeRange, type GameListData } from "@/lib/game-data";
import { playedAgo } from "@/lib/played-ago";
import { cn } from "@/lib/utils";

export type SortField = "name" | "year" | "rating" | "players" | "playtime" | "weight" | "rank" | "lastPlayed" | "plays" | "contributor" | "inCollection";
export type SortDirection = "asc" | "desc";

export interface GameTableProps {
  games: GameListData[];
  canManage?: boolean;
  selectedIds?: Set<string>;
  onLogPlay?: (game: GameListData) => void;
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
  onLend?: (game: GameListData) => void;
  onReturn?: (game: GameListData) => void;
  onEditLoan?: (game: GameListData) => void;
  onEditDetails?: (game: GameListData) => void;
  onOwnAgain?: (game: GameListData) => void;
  onRemoveFromCollection?: (game: GameListData) => void;
  onDeleteGame?: (game: GameListData) => void;
  scrapingIds?: Set<string>;
  queuedIds?: Set<string>;
  showRemoveFromList?: boolean;
  hasManualLists?: boolean;
  showInCollectionColumn?: boolean; // Show "In collection" column for list views
  showContributorEdit?: boolean; // Show "Change contributor" menu item
}

// On paper the columns size themselves and the name takes the rest
const CELL =
  "h-11 whitespace-nowrap border-b border-border px-3 text-right print:h-auto print:w-auto print:px-1 print:py-1";
const HEAD = cn(CELL, "bg-background text-[13px] font-medium text-muted-foreground print:text-[8px]");
// Below the page header. Only where nothing scrolls sideways: a scrolling box
// would hold the head itself
const STICKY_HEAD =
  "min-[85rem]:[&_thead_th]:sticky min-[85rem]:[&_thead_th]:top-[calc(4rem+var(--safe-top))] min-[85rem]:[&_thead_th]:z-20 print:[&_thead_th]:static";
const ON_HOVER =
  "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-data-popup-open:opacity-100 [@media(hover:none)]:opacity-100";

interface SortProps {
  sortField?: SortField;
  sortDirection?: SortDirection;
  onSort?: (field: SortField) => void;
}

function SortableHead({
  label,
  field,
  sortField,
  sortDirection,
  onSort,
  left,
  className,
}: SortProps & { label: string; field: SortField; left?: boolean; className?: string }) {
  const isActive = sortField === field;
  const Arrow = isActive && sortDirection === "desc" ? ArrowDown : ArrowUp;
  // Always there, so that sorting moves nothing
  const arrow = <Arrow className={cn("size-3", !isActive && "invisible")} aria-hidden />;

  return (
    <th
      scope="col"
      aria-sort={isActive ? (sortDirection === "asc" ? "ascending" : "descending") : undefined}
      className={cn(HEAD, left && "text-left", className)}
    >
      <button
        type="button"
        onClick={() => onSort?.(field)}
        className={cn(
          "inline-flex h-10 cursor-pointer items-center gap-1 rounded-sm print:inline print:h-auto outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          isActive && "text-foreground"
        )}
      >
        {!left && arrow}
        {label}
        {left && arrow}
      </button>
    </th>
  );
}

export function GameTable({
  games,
  canManage = false,
  selectedIds = new Set(),
  onSelectGame,
  onLogPlay,
  sortField,
  sortDirection,
  onSort,
  onToggleVisibility,
  onScrape,
  onEditImages,
  onAddToList,
  onRemoveFromList,
  onEditContributor,
  onLend,
  onReturn,
  onEditLoan,
  onEditDetails,
  onOwnAgain,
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

  const sort = { sortField, sortDirection, onSort };
  const selectable = canManage && !!onSelectGame;
  const selecting = games.some((game) => selectedIds.has(game.id));
  // Play data is only sent to signed-in viewers
  const showPlays = games.some((game) => game.playCount !== undefined);

  // List views have more columns: the table always scrolls sideways there
  const showOwned = canManage && showInCollectionColumn;
  const extra = showContributorEdit || showOwned;

  return (
    <div
      className={cn(
        "relative overflow-x-auto print:overflow-visible",
        !extra && "min-[85rem]:overflow-x-clip"
      )}
    >
      <table
        className={cn(
          "w-full table-fixed border-separate border-spacing-0 text-sm tabular-nums print:min-w-0 print:table-auto print:text-[8px] print:[&_thead]:table-row-group",
          // The fixed columns, and room left for the name
          extra ? "min-w-[76.5rem]" : cn("min-w-[63.5rem]", STICKY_HEAD)
        )}
      >
        <thead>
          <tr>
            {selectable && (
              <th scope="col" className={cn(HEAD, "w-12 print:hidden")}>
                <span className="sr-only">Select</span>
              </th>
            )}
            <SortableHead {...sort} label="Name" field="name" left className="print:w-full" />
            <th scope="col" className={cn(HEAD, "hidden w-[18%] text-left min-[112rem]:table-cell")}>
              Designer
            </th>
            <SortableHead {...sort} label="Year" field="year" className="w-16" />
            <SortableHead {...sort} label="Players" field="players" className="w-28" />
            <SortableHead {...sort} label="Minutes" field="playtime" className="w-24" />
            <SortableHead {...sort} label="Weight" field="weight" className="w-20" />
            <SortableHead {...sort} label="Rating" field="rating" className="w-20" />
            <SortableHead {...sort} label="BGG rank" field="rank" className="w-24" />
            {showPlays && (
              <>
                <SortableHead {...sort} label="Last played" field="lastPlayed" className="w-32" />
                <SortableHead {...sort} label="Plays" field="plays" className="hidden w-20 min-[112rem]:table-cell" />
              </>
            )}
            {showContributorEdit && (
              <SortableHead {...sort} label="Contributor" field="contributor" className="w-28" />
            )}
            {showOwned && (
              <SortableHead {...sort} label="In collection" field="inCollection" className="w-36" />
            )}
            {canManage && (
              <th scope="col" className={cn(HEAD, "w-14 print:hidden")}>
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {games.map((game) => {
            const imageUrl = game.selectedThumbnail || game.thumbnail || game.image || null;
            const isSelected = selectedIds.has(game.id);
            const menu = {
              game,
              isSelected,
              onSelect: onSelectGame,
              onLogPlay,
              onToggleVisibility,
              onScrape,
              onEditImages,
              onAddToList,
              onRemoveFromList,
              onEditContributor,
              onLend,
              onReturn,
              onEditLoan,
              onEditDetails,
              onOwnAgain,
              onRemoveFromCollection,
              onDeleteGame,
              isScraping: scrapingIds.has(game.id),
              isInQueue: queuedIds.has(game.id),
              isPending: queuedIds.has(game.id),
              showRemoveFromList,
              hasManualLists,
              showContributorEdit,
            };

            const row = (
              <tr
                key={game.id}
                data-state={isSelected ? "selected" : undefined}
                className={cn("group cursor-pointer hover:bg-card", isSelected && "bg-card")}
                onClick={(e) => {
                  // If user clicked a control inside the row, don't navigate
                  if ((e.target as HTMLElement).closest("button, a, label")) return;
                  router.push(gameHref(game.id));
                }}
              >
                {selectable && (
                  <td className={cn(CELL, "px-1 print:hidden")} onClick={(e) => e.stopPropagation()}>
                    <label className="flex size-10 items-center justify-center">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => onSelectGame!(game.id)}
                        aria-label={`Select ${game.name}`}
                        className={cn("size-[18px]", !selecting && ON_HOVER)}
                      />
                    </label>
                  </td>
                )}
                <th scope="row" className={cn(CELL, "text-left font-medium print:whitespace-normal")}>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative size-7 shrink-0 print:hidden">
                      {imageUrl ? (
                        <Image
                          src={imageUrl}
                          alt=""
                          fill
                          sizes="28px"
                          className={cn("rounded-[3px] object-contain", coverFade(game))}
                        />
                      ) : (
                        <div className="flex size-full items-center justify-center rounded-[3px] bg-muted">
                          <Dice6 className="size-3 text-muted-foreground" aria-hidden />
                        </div>
                      )}
                    </div>
                    {/* Flags go under the name, so they never squeeze it out */}
                    <div className="min-w-0">
                    <Link
                      href={gameHref(game.id)}
                      // A viewport of prefetches for every row is not worth it
                      prefetch={false}
                      title={game.name}
                      className="block truncate hover:underline print:whitespace-normal"
                    >
                      {game.name}
                    </Link>
                    <GameFlags
                      // The columns say it
                      game={{
                        ...game,
                        contributor: null,
                        previouslyOwned: game.previouslyOwned && !showOwned,
                      }}
                      className="font-normal print:text-[7px]"
                    />
                    </div>
                  </div>
                </th>
                <td className={cn(CELL, "hidden truncate text-left text-muted-foreground min-[112rem]:table-cell")}>
                  {game.designers.join(", ")}
                </td>
                <td className={cn(CELL, "text-muted-foreground")}>{game.yearPublished || "–"}</td>
                <td className={CELL}>
                  <PlayerTag game={game} className="print:h-auto print:text-[8px]" />
                </td>
                <td className={CELL}>{playtimeRange(game) ?? "–"}</td>
                <td className={CELL} title={game.weight ? `Complexity: ${game.weight.toFixed(1)}/5` : undefined}>
                  {game.weight ? game.weight.toFixed(1) : "–"}
                </td>
                <td className={CELL}>
                  <Rating value={game.rating} />
                </td>
                <td className={cn(CELL, "text-muted-foreground")}>
                  {game.bggRank ? game.bggRank.toLocaleString("en") : "–"}
                </td>
                {showPlays && (
                  <>
                    <td className={cn(CELL, "text-muted-foreground")} suppressHydrationWarning>
                      {playedAgo(game.lastPlayed ?? null)}
                    </td>
                    <td className={cn(CELL, "hidden min-[112rem]:table-cell")}>{game.playCount}</td>
                  </>
                )}
                {showContributorEdit && (
                  <td className={cn(CELL, "truncate text-muted-foreground")}>
                    {game.contributor ? game.contributor.displayName : "–"}
                  </td>
                )}
                {showOwned && (
                  <td
                    className={cn(
                      CELL,
                      !game.isInPrimaryCollection && !game.previouslyOwned && "text-muted-foreground"
                    )}
                  >
                    {game.isInPrimaryCollection ? "Yes" : game.previouslyOwned ? "Previously owned" : "No"}
                  </td>
                )}
                {canManage && (
                  <td className={cn(CELL, "px-2 print:hidden")} onClick={(e) => e.stopPropagation()}>
                    <div className={ON_HOVER}>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="size-10 md:size-8" />}>
                          <MoreVertical className="size-4" />
                          <span className="sr-only">Open menu</span>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56 max-md:w-66">
                          <GameMenuItems {...menu} />
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </td>
                )}
              </tr>
            );

            if (!canManage) return row;
            return (
              <ContextMenu key={game.id}>
                <ContextMenuTrigger render={row} />
                <ContextMenuContent className="w-56 max-md:w-66">
                  <GameMenuItems {...menu} asContext />
                </ContextMenuContent>
              </ContextMenu>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
