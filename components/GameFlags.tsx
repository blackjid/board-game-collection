import { AlertTriangle, Library, User } from "lucide-react";

import type { GameListData } from "@/lib/game-data";
import { missingBase } from "@/lib/game-data";
import { cn } from "@/lib/utils";

interface GameFlagsProps {
  game: GameListData;
  /** Grouped views: what an expansion without its base game still needs */
  requires?: string[];
  className?: string;
}

/** A cover fades when its game is no longer owned; GameFlags or a column says so in words */
export const coverFade = (game: Pick<GameListData, "previouslyOwned">) =>
  game.previouslyOwned && "opacity-60 saturate-60 print:opacity-100 print:saturate-100";

/** On list pages: this game is one of the collection's */
export function InCollectionMark({ game }: { game: GameListData }) {
  if (!game.isInPrimaryCollection) return null;
  return (
    <span title="In your collection" className="inline-flex shrink-0 text-success">
      <Library className="size-3" aria-hidden />
      <span className="sr-only">In your collection</span>
    </span>
  );
}

interface ExpansionToggleProps {
  name: string;
  count: number;
  /** How many of them are selected: said while they are folded */
  selected?: number;
  expanded: boolean;
  onToggle: () => void;
  className?: string;
}

/** The "+n" of a base game: folds and unfolds its expansions */
export function ExpansionToggle({ name, count, selected = 0, expanded, onToggle, className }: ExpansionToggleProps) {
  const marked = !expanded && selected > 0;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={`${count} expansion${count === 1 ? "" : "s"} of ${name}${selected ? `, ${selected} selected` : ""}`}
      onClick={onToggle}
      className={cn("group/badge z-10 flex h-10 min-w-10 cursor-pointer justify-end outline-none sm:h-8 print:hidden", className)}
    >
      <span
        className={cn(
          "whitespace-nowrap rounded-[5px] px-[7px] py-0.5 text-xs font-semibold group-focus-visible/badge:ring-2 group-focus-visible/badge:ring-ring",
          marked ? "bg-primary text-primary-foreground" : "bg-stone-950/85 text-stone-50"
        )}
      >
        {expanded ? "−" : "+"}
        {count}
        {marked && ` · ${selected} selected`}
      </span>
    </button>
  );
}

/** The exceptions worth a word under a game; nothing for most */
export function GameFlags({ game, requires, className }: GameFlagsProps) {
  const needs = requires?.length
    ? `Requires: ${requires.join(", ")}`
    : missingBase(game)
      ? "Missing base"
      : null;
  const works = !requires?.length && missingBase(game)
    ? `Works with: ${game.expandsGames.map((g) => g.name).join(", ")}`
    : null;

  const flags = [
    game.isExpansion && <span key="expansion">Expansion</span>,
    needs && (
      <span
        key="needs"
        // Above the link that covers a card or row, or the title is unreachable
        className="relative z-10 flex min-w-0 items-center gap-1 text-warning print:hidden"
        title={works ?? needs}
      >
        <AlertTriangle className="size-3 shrink-0" aria-hidden />
        <span className="truncate">{needs}</span>
        {works && <span className="sr-only">. {works}</span>}
      </span>
    ),
    game.previouslyOwned && <span key="previous" className="text-foreground">Previously owned</span>,
    game.lentTo && <span key="lent" className="min-w-0 truncate text-foreground">Lent to {game.lentTo}</span>,
    !game.lastScraped && (
      <span key="details" className="print:hidden">
        No details yet
      </span>
    ),
    // Only when someone else brought it
    game.contributor && (
      <span key="contributor" className="flex min-w-0 items-center gap-1 text-info">
        <User className="size-3 shrink-0" aria-hidden />
        <span className="truncate">{game.contributor.displayName}</span>
      </span>
    ),
  ].filter(Boolean);

  if (flags.length === 0) return null;
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground", className)}>
      {flags}
    </div>
  );
}
