"use client";

import { ArrowDown, ArrowUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SORT_LABELS,
  naturalDirection,
  sortAllowed,
  type ListView,
  type SortKey,
  type ViewOptions,
} from "@/lib/list-view";

const CHOICES: SortKey[] = ["default", "name", "rating", "year", "lastPlayed", "plays", "added"];

export function SortControl({
  view,
  options,
  onChange,
}: {
  view: ListView;
  options: ViewOptions;
  onChange: (patch: Partial<ListView>) => void;
}) {
  // A table header may have chosen something the menu doesn't offer
  const choices = CHOICES.includes(view.sort) ? CHOICES : [...CHOICES, view.sort];

  return (
    <div className="flex items-center gap-1">
      <span className="text-muted-foreground text-xs hidden sm:inline">Sort:</span>
      <Select
        items={SORT_LABELS}
        value={view.sort}
        onValueChange={(value) => {
          const sort = value as SortKey;
          onChange({ sort, dir: naturalDirection(sort) });
        }}
      >
        <SelectTrigger size="sm" className="w-32" aria-label="Sort by">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices
            .filter((sort) => sortAllowed(sort, options))
            .map((sort) => (
              <SelectItem key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => onChange({ dir: view.dir === "asc" ? "desc" : "asc" })}
        title={view.dir === "asc" ? "Ascending" : "Descending"}
      >
        {view.dir === "asc" ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
        <span className="sr-only">Reverse sort order</span>
      </Button>
    </div>
  );
}
