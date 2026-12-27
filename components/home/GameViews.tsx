"use client";

import { memo } from "react";
import { AlertTriangle, Puzzle } from "lucide-react";

import { GameCard } from "@/components/GameCard";
import { GameRowItem, type GameRowItemProps } from "@/components/GameRowItem";
import { GameContextMenu, GameKebab } from "@/components/GameMenuItems";
import { Checkbox } from "@/components/ui/checkbox";
import type { GameGroup, GameListData } from "@/lib/game-data";

/** What every row or card gets alike; the callbacks must be stable for them to stay memoized */
export type SharedRowProps = Omit<
  GameRowItemProps,
  "game" | "isSelected" | "isScraping" | "isInQueue" | "isPending"
>;

type SelectableCardProps = GameRowItemProps & { sizes: string };

const SelectableCard = memo(function SelectableCard({
  sizes,
  canManage,
  isSelected = false,
  onSelect,
  ...menu
}: SelectableCardProps) {
  const { game } = menu;
  if (!canManage) return <GameCard game={game} sizes={sizes} />;

  return (
    <GameContextMenu {...menu}>
      <div className="relative">
        {onSelect && (
          <div
            className="absolute top-2 left-2 z-20 print:hidden"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <Checkbox
              checked={isSelected}
              onCheckedChange={() => onSelect(game.id)}
              aria-label={`Select ${game.name}`}
              className="bg-background/80 backdrop-blur-sm"
            />
          </div>
        )}
        <GameCard game={game} sizes={sizes} />
        {/* Over the cover's free corner, outside the card's link */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 aspect-square print:hidden">
          <GameKebab
            {...menu}
            variant="secondary"
            className="pointer-events-auto absolute bottom-2 right-2 shadow-md"
          />
        </div>
      </div>
    </GameContextMenu>
  );
});

const GRID = "game-grid-custom grid gap-3 sm:gap-4 grid-cols-2 print:grid-cols-6 print:gap-2";

interface ViewProps {
  games: GameListData[];
  /** Base games with their expansions, or null for a flat grid */
  groups: GameGroup<GameListData>[] | null;
  rowProps: SharedRowProps;
  selectedIds: Set<string>;
  scrapingIds: Set<string>;
  queuedIds: Set<string>;
  pendingIds: Set<string>;
}

/** One game's own props, for a row or a card */
function gameProps(
  game: GameListData,
  { rowProps, selectedIds, scrapingIds, queuedIds, pendingIds }: Omit<ViewProps, "games" | "groups">
): GameRowItemProps {
  return {
    ...rowProps,
    game,
    isSelected: selectedIds.has(game.id),
    isScraping: scrapingIds.has(game.id),
    isInQueue: queuedIds.has(game.id),
    isPending: pendingIds.has(game.id),
  };
}

export function CardGrid({ games, groups, columns, ...state }: ViewProps & { columns: number }) {
  const sizes = `(max-width: 640px) 50vw, ${Math.ceil(100 / columns)}vw`;
  const card = (game: GameListData) => (
    <SelectableCard key={game.id} {...gameProps(game, state)} sizes={sizes} />
  );

  return (
    <>
      <style>{`
        @media (min-width: 640px) {
          .game-grid-custom {
            grid-template-columns: repeat(${columns}, minmax(0, 1fr)) !important;
          }
        }
      `}</style>
      {groups ? (
        // Grouped view - show base games with their expansions nested
        <div className="space-y-6">
          {groups.map((group) => (
            <div key={group.baseGame.id} className="space-y-3">
              {/* Base game or orphaned expansion header */}
              <div className="flex items-center gap-2">
                {group.isOrphanedExpansion ? (
                  <div className="flex items-center gap-2 text-warning">
                    <AlertTriangle className="size-4" />
                    <span className="text-sm font-medium">
                      {group.missingRequirements.length > 0
                        ? `Requires: ${group.missingRequirements.join(", ")}`
                        : "Expansion (base game not in collection)"}
                    </span>
                  </div>
                ) : group.expansions.length > 0 ? (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Puzzle className="size-4" />
                    <span className="text-sm font-medium">
                      {group.expansions.length} expansion{group.expansions.length !== 1 ? "s" : ""} in collection
                    </span>
                  </div>
                ) : null}
              </div>

              <div className={GRID}>{card(group.baseGame)}</div>

              {/* Expansion cards - indented */}
              {group.expansions.length > 0 && (
                <div className="ml-6 border-l-2 border-purple-500/30 pl-4">
                  <div className={GRID}>{group.expansions.map(card)}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className={GRID}>{games.map(card)}</div>
      )}
    </>
  );
}

const ROWS = "divide-y divide-border rounded-lg border border-border overflow-hidden";

export function RowList({ games, groups, ...state }: ViewProps) {
  const row = (game: GameListData) => <GameRowItem key={game.id} {...gameProps(game, state)} />;

  if (!groups) return <div className={ROWS}>{games.map(row)}</div>;

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.baseGame.id} className="space-y-1">
          {/* Group header */}
          {(group.isOrphanedExpansion || group.expansions.length > 0) && (
            <div className="flex items-center gap-2 px-3 py-1">
              {group.isOrphanedExpansion ? (
                <div className="flex items-center gap-2 text-warning text-xs">
                  <AlertTriangle className="size-3" />
                  <span>
                    {group.missingRequirements.length > 0
                      ? `Requires: ${group.missingRequirements.slice(0, 2).join(", ")}${group.missingRequirements.length > 2 ? "..." : ""}`
                      : "Base game not in collection"}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-muted-foreground text-xs">
                  <Puzzle className="size-3" />
                  <span>{group.expansions.length} expansion{group.expansions.length !== 1 ? "s" : ""}</span>
                </div>
              )}
            </div>
          )}

          <div className={ROWS}>{row(group.baseGame)}</div>

          {/* Expansions - indented */}
          {group.expansions.length > 0 && (
            <div className="ml-6 border-l-2 border-purple-500/30 pl-4">
              <div className={ROWS}>{group.expansions.map(row)}</div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
