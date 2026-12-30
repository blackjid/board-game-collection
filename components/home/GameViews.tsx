"use client";

import { memo, useCallback, useState } from "react";

import { GameCard } from "@/components/GameCard";
import { GameRowItem, type GameRowItemProps } from "@/components/GameRowItem";
import { GameContextMenu, GameKebab } from "@/components/GameMenuItems";
import { Checkbox } from "@/components/ui/checkbox";
import type { GameGroup, GameListData } from "@/lib/game-data";
import { cn } from "@/lib/utils";

/** What every row or card gets alike; the callbacks must be stable for them to stay memoized */
export type SharedRowProps = Omit<
  GameRowItemProps,
  | "game"
  | "isSelected"
  | "isScraping"
  | "isInQueue"
  | "isPending"
  | "requires"
  | "expansions"
  | "selectedExpansions"
  | "expanded"
  | "onToggleExpansions"
>;

type ShelfCardProps = GameRowItemProps & {
  sizes: string;
  /** Folded under its base game: kept for print only */
  folded?: boolean;
};

/** Shown on hover or keyboard focus; never an invisible target for a finger */
const ON_HOVER =
  "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 has-data-popup-open:pointer-events-auto has-data-popup-open:opacity-100 motion-safe:transition-opacity";

/** A finger cannot hover: the menu stays, as a small chip on the cover */
const ON_TOUCH =
  "[@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100";
const QUIET =
  "[@media(hover:none)]:bg-transparent [@media(hover:none)]:shadow-none [@media(hover:none)]:[&_svg]:size-6 [@media(hover:none)]:[&_svg]:rounded-full [@media(hover:none)]:[&_svg]:bg-background/75 [@media(hover:none)]:[&_svg]:p-1 max-md:bg-transparent max-md:text-muted-foreground max-md:shadow-none max-md:[&_svg]:bg-transparent";

const ShelfCard = memo(function ShelfCard({
  sizes,
  expansions,
  expanded,
  onToggleExpansions,
  selectedExpansions,
  folded,
  requires,
  canManage,
  selecting,
  ...menu
}: ShelfCardProps) {
  const { game, isSelected = false, onSelect } = menu;
  const card = (
    <GameCard
      game={game}
      sizes={sizes}
      expansions={expansions}
      expanded={expanded}
      onToggleExpansions={onToggleExpansions}
      selectedExpansions={selectedExpansions}
      requires={requires}
      isSelected={isSelected}
      action={
        canManage && (
          <div className={cn(ON_HOVER, ON_TOUCH)}>
            <GameKebab {...menu} variant="secondary" className={cn("size-10 shadow-md", QUIET)} />
          </div>
        )
      }
    />
  );
  const className = cn("group @container relative min-w-0 pb-7", folded && "hidden print:block");
  if (!canManage) {
    return (
      <div role="listitem" className={className}>
        {card}
      </div>
    );
  }

  return (
    <GameContextMenu {...menu}>
      <div role="listitem" className={className}>
        {card}
        {onSelect && (
          <label
            className={cn(
              "absolute left-0 top-[calc(100cqw-2.75rem)] z-10 flex size-10 items-center justify-center print:hidden",
              !selecting && ON_HOVER
            )}
          >
            <span className="flex rounded-md bg-background p-1.5">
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
    </GameContextMenu>
  );
});

interface ViewProps {
  games: GameListData[];
  /** Base games with their expansions, or null for a flat view */
  groups: GameGroup<GameListData>[] | null;
  /** A search or filter is on: matches inside a group are shown */
  narrowed: boolean;
  rowProps: SharedRowProps;
  selectedIds: Set<string>;
  scrapingIds: Set<string>;
  queuedIds: Set<string>;
  pendingIds: Set<string>;
}

/** One game's own props, for a row or a card */
function gameProps(
  game: GameListData,
  { rowProps, selectedIds, scrapingIds, queuedIds, pendingIds }: Omit<ViewProps, "games" | "groups" | "narrowed">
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

/** How many of the listed expansions each listed base game has */
function expansionCounts(games: GameListData[]) {
  const bases = new Set(games.filter((g) => !g.isExpansion).map((g) => g.id));
  const counts = new Map<string, number>();
  for (const game of games) {
    if (!game.isExpansion) continue;
    for (const { id } of game.expandsGames) {
      if (bases.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/** Which base games show their expansions: all of them while narrowed, until pressed */
function useFolding(narrowed: boolean) {
  const [chosen, setChosen] = useState<Map<string, boolean>>(new Map());
  const toggle = useCallback(
    (id: string) => setChosen((prev) => new Map(prev).set(id, !(prev.get(id) ?? narrowed))),
    [narrowed]
  );
  return { isOpen: (id: string) => chosen.get(id) ?? narrowed, toggle };
}

/** A base game's part in its group */
function groupProps(
  group: GameGroup<GameListData>,
  selectedIds: Set<string>,
  { isOpen, toggle }: ReturnType<typeof useFolding>
) {
  return {
    expansions: group.expansions.length,
    selectedExpansions: group.expansions.filter((e) => selectedIds.has(e.id)).length,
    expanded: isOpen(group.baseGame.id),
    onToggleExpansions: toggle,
    requires: group.isOrphanedExpansion ? group.missingRequirements : undefined,
  };
}

/**
 * Covers standing on shelf lines. Grouped, expansions are folded under their
 * base game until its "+n" is pressed; print shows them all.
 */
export function Shelf({ games, groups, narrowed, largeCovers, ...state }: ViewProps & { largeCovers: boolean }) {
  const folding = useFolding(narrowed);
  const sizes = `(max-width: 640px) 50vw, ${largeCovers ? "max(300px, 14vw)" : "max(230px, 10vw)"}`;
  const card = (game: GameListData, extra: Partial<ShelfCardProps> = {}, key = game.id) => (
    <ShelfCard key={key} {...gameProps(game, state)} sizes={sizes} {...extra} />
  );
  const counts = groups ? null : expansionCounts(games);

  return (
    <div
      role="list"
      className={cn(
        "grid grid-cols-2 gap-x-[18px] sm:gap-x-6 print:grid-cols-6 print:gap-x-2",
        largeCovers
          ? "sm:grid-cols-[repeat(auto-fill,minmax(max(220px,13vw),1fr))]"
          : "sm:grid-cols-[repeat(auto-fill,minmax(clamp(150px,9vw,210px),1fr))]"
      )}
    >
      {groups
        ? groups.flatMap((group) => {
            const props = groupProps(group, state.selectedIds, folding);
            return [
              card(group.baseGame, props),
              // One expansion may stand under several base games
              ...group.expansions.map((expansion) =>
                card(expansion, { folded: !props.expanded }, `${group.baseGame.id}/${expansion.id}`)
              ),
            ];
          })
        : games.map((game) => card(game, { expansions: counts!.get(game.id) }))}
    </div>
  );
}

const ROWS = "divide-y divide-border md:divide-y-0";

export function RowList({ games, groups, narrowed, ...state }: ViewProps) {
  const folding = useFolding(narrowed);
  const row = (game: GameListData, extra: Partial<GameRowItemProps> = {}) => (
    <GameRowItem {...gameProps(game, state)} {...extra} />
  );

  return (
    <div role="list" className={cn("@container", ROWS)}>
      {groups
        ? groups.map((group) => {
            const props = groupProps(group, state.selectedIds, folding);
            return (
              <div role="listitem" key={group.baseGame.id} className={ROWS}>
                {row(group.baseGame, props)}
                {group.expansions.length > 0 && (
                  <div
                    role="list"
                    className={cn("ml-6 border-l-2 border-border pl-1", ROWS, !props.expanded && "hidden print:block")}
                  >
                    {group.expansions.map((expansion) => (
                      <div role="listitem" key={expansion.id}>
                        {row(expansion)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        : games.map((game) => (
            <div role="listitem" key={game.id}>
              {row(game)}
            </div>
          ))}
    </div>
  );
}
