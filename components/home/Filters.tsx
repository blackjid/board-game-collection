"use client";

import { useId, useMemo, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { GameListData } from "@/lib/game-data";
import {
  AGE_OPTIONS,
  NO_FILTERS,
  PLAYER_OPTIONS,
  TIME_OPTIONS,
  WEIGHT_OPTIONS,
  type ListFilters,
} from "@/lib/list-view";

type Option = [value: string, label: string];

/** A native select: the best picker a phone has */
function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: Option[];
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="h-9 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm"
      >
        <option value="">Any</option>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The values games have, plus the chosen one (a link may name one none has) */
function namesIn(games: GameListData[], key: "categories" | "mechanics" | "designers", chosen: string | null): Option[] {
  const names = new Set(games.flatMap((game) => game[key]));
  if (chosen) names.add(chosen);
  return [...names].sort((a, b) => a.localeCompare(b)).map((name) => [name, name]);
}

interface FiltersProps {
  games: GameListData[];
  filters: ListFilters;
  matches: number;
  canSeePlays: boolean;
  canFilterPrevious?: boolean;
  onChange: (patch: Partial<ListFilters>) => void;
}

export function activeFilters(filters: ListFilters) {
  const chips: { key: keyof ListFilters; label: string }[] = [];
  const { players, time, weight, age, category, mechanic, designer } = filters;
  if (players) chips.push({ key: "players", label: `Players: ${players}` });
  if (time) chips.push({ key: "time", label: TIME_OPTIONS[time].label });
  if (weight) chips.push({ key: "weight", label: WEIGHT_OPTIONS[weight].label });
  if (age !== null) chips.push({ key: "age", label: `Youngest player: ${age}` });
  if (category) chips.push({ key: "category", label: category });
  if (mechanic) chips.push({ key: "mechanic", label: mechanic });
  if (designer) chips.push({ key: "designer", label: `By ${designer}` });
  if (filters.neverPlayed) chips.push({ key: "neverPlayed", label: "Never played" });
  if (filters.previous) chips.push({ key: "previous", label: "Previously owned" });
  return chips;
}

function FilterFields({
  games,
  filters,
  canSeePlays,
  canFilterPrevious,
  onChange,
}: Omit<FiltersProps, "matches">) {
  const names = useMemo(
    () => ({
      category: namesIn(games, "categories", filters.category),
      mechanic: namesIn(games, "mechanics", filters.mechanic),
      designer: namesIn(games, "designers", filters.designer),
    }),
    [games, filters.category, filters.mechanic, filters.designer]
  );
  const ranges = (options: Record<string, { label: string }>): Option[] =>
    Object.entries(options).map(([value, { label }]) => [value, label]);

  return (
    <div className="space-y-4 px-4">
      <FilterSelect
        label="Players"
        value={filters.players}
        options={PLAYER_OPTIONS.map((n) => [n, n === "7+" ? "7 or more" : n])}
        onChange={(players) => onChange({ players: players as ListFilters["players"] })}
      />
      <FilterSelect
        label="Play time"
        value={filters.time}
        options={ranges(TIME_OPTIONS)}
        onChange={(time) => onChange({ time: time as ListFilters["time"] })}
      />
      <FilterSelect
        label="Weight"
        value={filters.weight}
        options={ranges(WEIGHT_OPTIONS)}
        onChange={(weight) => onChange({ weight: weight as ListFilters["weight"] })}
      />
      <FilterSelect
        label="Youngest player's age"
        value={filters.age === null ? null : String(filters.age)}
        options={AGE_OPTIONS.map((age) => [String(age), String(age)])}
        onChange={(age) => onChange({ age: age === null ? null : Number(age) })}
      />
      {(["category", "mechanic", "designer"] as const).map((key) => (
        <FilterSelect
          key={key}
          label={key[0].toUpperCase() + key.slice(1)}
          value={filters[key]}
          options={names[key]}
          onChange={(value) => onChange({ [key]: value })}
        />
      ))}
      {canSeePlays && (
        <Label className="flex items-center gap-2 py-1">
          <Checkbox
            checked={filters.neverPlayed}
            onCheckedChange={(checked) => onChange({ neverPlayed: checked === true })}
          />
          Never played
        </Label>
      )}
      {canFilterPrevious && (
        <Label className="flex items-center gap-2 py-1">
          <Checkbox
            checked={filters.previous}
            onCheckedChange={(checked) => onChange({ previous: checked === true })}
          />
          Previously owned
        </Label>
      )}
    </div>
  );
}

/** The filter button and its panel */
export function FilterSheet(props: FiltersProps) {
  const [open, setOpen] = useState(false);
  const count = activeFilters(props.filters).length;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant={count ? "default" : "outline"} size="sm" className="gap-1.5">
          <SlidersHorizontal className="size-4" />
          <span className="text-xs">Filters{count > 0 && ` (${count})`}</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Games with no data for a filter are left out.</SheetDescription>
        </SheetHeader>
        <FilterFields {...props} />
        <SheetFooter>
          <Button onClick={() => setOpen(false)}>
            Show {props.matches} game{props.matches !== 1 ? "s" : ""}
          </Button>
          <Button variant="ghost" disabled={!count} onClick={() => props.onChange(NO_FILTERS)}>
            Clear filters
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function unknownNote(unknown: number) {
  return `${unknown} more left out: no data for ${unknown === 1 ? "it" : "them"} to filter on`;
}

/** What is narrowing the list, how much is left, and a way out */
export function FilterSummary({
  filters,
  matches,
  total,
  unknown,
  onChange,
  onClearAll,
}: {
  filters: ListFilters;
  matches: number;
  total: number;
  unknown: number;
  onChange: (patch: Partial<ListFilters>) => void;
  onClearAll: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 sm:px-6 py-2 text-xs text-muted-foreground print:hidden">
      <span role="status">
        {matches} of {total} game{total !== 1 ? "s" : ""}
      </span>
      {activeFilters(filters).map(({ key, label }) => (
        <Badge key={key} variant="secondary" asChild>
          <button
            type="button"
            aria-label={`Remove filter ${label}`}
            onClick={() => onChange({ [key]: NO_FILTERS[key] })}
          >
            {label}
            <X />
          </button>
        </Badge>
      ))}
      <Button variant="link" size="sm" className="h-auto px-1 text-xs" onClick={onClearAll}>
        Clear all
      </Button>
      {unknown > 0 && <span className="text-warning">{unknownNote(unknown)}</span>}
    </div>
  );
}
