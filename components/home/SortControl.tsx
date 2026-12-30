"use client";

import { ArrowDown, ArrowDownUp, ArrowUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SORT_LABELS,
  naturalDirection,
  sortAllowed,
  type ListView,
  type SortDirection,
  type SortKey,
  type ViewOptions,
} from "@/lib/list-view";

const CHOICES: SortKey[] = ["default", "name", "rating", "year", "lastPlayed", "plays", "added"];

export interface SortProps {
  view: ListView;
  options: ViewOptions;
  onChange: (patch: Partial<ListView>) => void;
  /** Null where the view has no grouping */
  canGroup: boolean;
  /** Null outside the shelf view */
  largeCovers: boolean | null;
  onLargeCovers: (large: boolean) => void;
}

/** What a view can be sorted by */
export function sortChoices(chosen: SortKey, options: ViewOptions) {
  // A table header may have chosen something the menu doesn't offer
  const choices = CHOICES.includes(chosen) ? CHOICES : [...CHOICES, chosen];
  return choices.filter((sort) => sortAllowed(sort, options));
}

/** Order, direction and how the games are laid out, for any dropdown menu */
export function SortItems({ view, options, onChange, canGroup, largeCovers, onLargeCovers }: SortProps) {
  return (
    <>
      <DropdownMenuRadioGroup
        aria-label="Sort by"
        value={view.sort}
        onValueChange={(value) => {
          const sort = value as SortKey;
          onChange({ sort, dir: naturalDirection(sort) });
        }}
      >
        <DropdownMenuLabel className="text-[13px] font-normal text-muted-foreground">
          Sort by
        </DropdownMenuLabel>
        {sortChoices(view.sort, options).map((sort) => (
          <DropdownMenuRadioItem key={sort} value={sort}>
            {SORT_LABELS[sort]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuRadioGroup
        aria-label="Order"
        value={view.dir}
        onValueChange={(dir) => onChange({ dir: dir as SortDirection })}
      >
        <DropdownMenuRadioItem value="asc">Ascending</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="desc">Descending</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      {(canGroup || largeCovers !== null) && <DropdownMenuSeparator />}
      {canGroup && (
        <DropdownMenuCheckboxItem
          checked={view.grouped}
          onCheckedChange={(grouped) => onChange({ grouped })}
        >
          Group by base game
        </DropdownMenuCheckboxItem>
      )}
      {largeCovers !== null && (
        <DropdownMenuCheckboxItem
          checked={largeCovers}
          onCheckedChange={onLargeCovers}
        >
          Larger covers
        </DropdownMenuCheckboxItem>
      )}
    </>
  );
}

/** Not on a phone: there the order is with the filters */
export function SortMenu(props: SortProps) {
  const { sort, dir } = props.view;
  const Direction = dir === "asc" ? ArrowUp : ArrowDown;
  const label = `Sort by ${SORT_LABELS[sort]}, ${dir === "asc" ? "ascending" : "descending"}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className="h-9 min-w-10 gap-1.5 px-2 max-md:hidden xl:px-3"
            aria-label={label}
            title={label}
          />
        }
      >
        <ArrowDownUp className="size-4" />
        <span className="hidden xl:inline">{SORT_LABELS[sort]}</span>
        <Direction className="hidden size-3.5 text-muted-foreground xl:inline" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 max-md:w-66">
        <SortItems {...props} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
