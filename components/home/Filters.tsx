"use client";

import { useId, useMemo, useState } from "react";
import { ListFilter as ListFilterIcon, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { pageWidth } from "@/lib/page-width";
import type { GameListData } from "@/lib/game-data";
import {
  AGE_OPTIONS,
  NO_FILTERS,
  PLAYER_OPTIONS,
  TIME_OPTIONS,
  WEIGHT_OPTIONS,
  type ListFilters,
} from "@/lib/list-view";
import { cn } from "@/lib/utils";

type Option = [value: string, label: string];

/** A label and a native select, the best picker a phone has */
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
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="shrink-0 text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="h-10 min-w-0 max-w-[60%] cursor-pointer truncate rounded-md bg-transparent text-right text-base text-muted-foreground hover:text-foreground sm:h-9 sm:text-sm [&>option]:bg-popover [&>option]:text-popover-foreground"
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

/** One of a few values, all in sight; pressing the chosen one clears it */
function FilterChips({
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
    <div role="group" aria-labelledby={id}>
      <p id={id} className="mb-2 text-sm font-medium">
        {label}
      </p>
      <div className="flex flex-wrap gap-1">
        {options.map(([optionValue, optionLabel]) => (
          <Button
            key={optionValue}
            size="sm"
            variant={value === optionValue ? "default" : "secondary"}
            aria-pressed={value === optionValue}
            className="h-10 min-w-10 px-2.5 sm:h-[34px] sm:min-w-[34px]"
            onClick={() => onChange(value === optionValue ? null : optionValue)}
          >
            {optionLabel}
          </Button>
        ))}
      </div>
    </div>
  );
}

const TIME_CHIPS: Record<keyof typeof TIME_OPTIONS, string> = {
  quick: "Up to 30 min",
  medium: "31–60",
  long: "61–120",
  epic: "Over 2 h",
};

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
  canFilterLent?: boolean;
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
  if (filters.lent) chips.push({ key: "lent", label: "Lent out" });
  if (filters.previous) chips.push({ key: "previous", label: "Previously owned" });
  return chips;
}

function FilterFields({
  games,
  filters,
  canSeePlays,
  canFilterPrevious,
  canFilterLent,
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

  return (
    <div className="space-y-4">
      <FilterChips
        label="Players"
        value={filters.players}
        options={PLAYER_OPTIONS.map((n) => [n, n])}
        onChange={(players) => onChange({ players: players as ListFilters["players"] })}
      />
      <FilterChips
        label="Time"
        value={filters.time}
        options={Object.entries(TIME_CHIPS)}
        onChange={(time) => onChange({ time: time as ListFilters["time"] })}
      />
      <FilterChips
        label="Weight"
        value={filters.weight}
        options={Object.entries(WEIGHT_OPTIONS).map(([value, { label }]) => [value, label.split(" (")[0]])}
        onChange={(weight) => onChange({ weight: weight as ListFilters["weight"] })}
      />
      <div>
        {(["category", "mechanic", "designer"] as const).map((key) => (
          <FilterSelect
            key={key}
            label={key[0].toUpperCase() + key.slice(1)}
            value={filters[key]}
            options={names[key]}
            onChange={(value) => onChange({ [key]: value })}
          />
        ))}
        <FilterSelect
          label="Youngest player"
          value={filters.age === null ? null : String(filters.age)}
          options={AGE_OPTIONS.map((age) => [String(age), String(age)])}
          onChange={(age) => onChange({ age: age === null ? null : Number(age) })}
        />
        {canSeePlays && (
          <Label className="flex h-10 items-center justify-between sm:h-9">
            Never played
            <Checkbox
              checked={filters.neverPlayed}
              onCheckedChange={(checked) => onChange({ neverPlayed: checked === true })}
              className="size-[18px]"
            />
          </Label>
        )}
        {canFilterLent && (
          <Label className="flex h-10 items-center justify-between sm:h-9">
            Lent out
            <Checkbox
              checked={filters.lent}
              onCheckedChange={(checked) => onChange({ lent: checked === true })}
              className="size-[18px]"
            />
          </Label>
        )}
        {canFilterPrevious && (
          <Label className="flex h-10 items-center justify-between sm:h-9">
            Previously owned
            <Checkbox
              checked={filters.previous}
              onCheckedChange={(checked) => onChange({ previous: checked === true })}
              className="size-[18px]"
            />
          </Label>
        )}
      </div>
    </div>
  );
}

/** The filter button and its panel */
export function FilterPopover(props: FiltersProps) {
  const [open, setOpen] = useState(false);
  const count = activeFilters(props.filters).length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            className="h-10 min-w-10 px-2 md:h-9 xl:px-3"
            aria-label={count ? `Filters (${count})` : "Filters"}
            title="Filter"
          />
        }
      >
        <ListFilterIcon className="size-4" />
        <span className="hidden xl:inline">Filter</span>
        {count > 0 && (
          <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
            {count}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Filters"
        className="max-h-(--available-height) w-[min(21.25rem,calc(100vw-1rem))] overflow-y-auto rounded-xl p-3"
      >
        <FilterFields {...props} />
        <p className="mt-3 text-xs text-muted-foreground">Games with no data for a filter are left out.</p>
        <div className="mt-3 flex justify-between gap-2 border-t border-border pt-3">
          <Button variant="ghost" disabled={!count} onClick={() => props.onChange(NO_FILTERS)}>
            Clear
          </Button>
          <Button onClick={() => setOpen(false)}>
            Show {props.matches} game{props.matches !== 1 ? "s" : ""}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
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
    <div className={cn(pageWidth(), "flex flex-wrap items-center gap-2 pb-2 text-xs text-muted-foreground print:hidden")}>
      <span role="status">
        {matches} of {total} game{total !== 1 ? "s" : ""}
      </span>
      {activeFilters(filters).map(({ key, label }) => (
        <Badge key={key} variant="secondary" render={<button type="button" aria-label={`Remove filter ${label}`} onClick={() => onChange({ [key]: NO_FILTERS[key] })} />}>
            {label}
            <X />
          </Badge>
      ))}
      <Button variant="link" size="sm" className="h-auto px-1 text-xs" onClick={onClearAll}>
        Clear all
      </Button>
      {unknown > 0 && <span className="text-warning">{unknownNote(unknown)}</span>}
    </div>
  );
}
