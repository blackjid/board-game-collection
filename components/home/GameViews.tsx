"use client";

import { memo } from "react";
import { AlertTriangle, Puzzle } from "lucide-react";

import { GameCard } from "@/components/GameCard";
import { GameRowItem, type GameRowItemProps } from "@/components/GameRowItem";
import { Checkbox } from "@/components/ui/checkbox";
import type { GameGroup, GameListData } from "@/lib/game-data";

interface SelectableCardProps {
  game: GameListData;
  sizes: string;
  isAdmin: boolean;
  isSelected: boolean;
  onSelect: (gameId: string) => void;
}

const SelectableCard = memo(function SelectableCard({
  game,
  sizes,
  isAdmin,
  isSelected,
  onSelect,
}: SelectableCardProps) {
  return (
    <div className="relative">
      {/* Selection checkbox for admin */}
      {isAdmin && (
        <div
          className="absolute top-2 left-2 z-20"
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
    </div>
  );
});

const GRID = "game-grid-custom grid gap-3 sm:gap-4 grid-cols-2 print:grid-cols-6 print:gap-2";

interface CardGridProps {
  games: GameListData[];
  /** Base games with their expansions, or null for a flat grid */
  groups: GameGroup<GameListData>[] | null;
  columns: number;
  isAdmin: boolean;
  selectedIds: Set<string>;
  onSelect: (gameId: string) => void;
}

export function CardGrid({ games, groups, columns, isAdmin, selectedIds, onSelect }: CardGridProps) {
  const sizes = `(max-width: 640px) 50vw, ${Math.ceil(100 / columns)}vw`;
  const card = (game: GameListData) => (
    <SelectableCard
      key={game.id}
      game={game}
      sizes={sizes}
      isAdmin={isAdmin}
      isSelected={selectedIds.has(game.id)}
      onSelect={onSelect}
    />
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
                  <div className="flex items-center gap-2 text-amber-500">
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

/** What every row gets alike; the callbacks must be stable for rows to stay memoized */
export type SharedRowProps = Omit<
  GameRowItemProps,
  "game" | "isSelected" | "isScraping" | "isInQueue" | "isPending"
>;

interface RowListProps {
  games: GameListData[];
  groups: GameGroup<GameListData>[] | null;
  rowProps: SharedRowProps;
  selectedIds: Set<string>;
  scrapingIds: Set<string>;
  queuedIds: Set<string>;
  pendingIds: Set<string>;
}

const ROWS = "divide-y divide-border rounded-lg border border-border overflow-hidden";

export function RowList({
  games,
  groups,
  rowProps,
  selectedIds,
  scrapingIds,
  queuedIds,
  pendingIds,
}: RowListProps) {
  const row = (game: GameListData) => (
    <GameRowItem
      key={game.id}
      {...rowProps}
      game={game}
      isSelected={selectedIds.has(game.id)}
      isScraping={scrapingIds.has(game.id)}
      isInQueue={queuedIds.has(game.id)}
      isPending={pendingIds.has(game.id)}
    />
  );

  if (!groups) return <div className={ROWS}>{games.map(row)}</div>;

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.baseGame.id} className="space-y-1">
          {/* Group header */}
          {(group.isOrphanedExpansion || group.expansions.length > 0) && (
            <div className="flex items-center gap-2 px-3 py-1">
              {group.isOrphanedExpansion ? (
                <div className="flex items-center gap-2 text-amber-500 text-xs">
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
