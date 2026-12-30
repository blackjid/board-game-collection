"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ListFilter as ListFilterIcon, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { PHONE_HEADING, SEGMENT, SEGMENTS } from "@/components/ui/phone-form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSidebar } from "@/components/ui/sidebar";
import { sortChoices, type SortProps } from "@/components/home/SortControl";
import { pageWidth } from "@/lib/page-width";
import type { GameListData } from "@/lib/game-data";
import {
  AGE_OPTIONS,
  NO_FILTERS,
  PLAYER_OPTIONS,
  SORT_LABELS,
  TIME_OPTIONS,
  WEIGHT_OPTIONS,
  naturalDirection,
  type ListFilters,
  type SortKey,
} from "@/lib/list-view";
import { cn } from "@/lib/utils";

const SELECT =
  "h-12 min-w-0 max-w-[60%] cursor-pointer truncate rounded-md bg-transparent text-right text-base text-muted-foreground hover:text-foreground md:h-9 md:text-sm [&>option]:bg-popover [&>option]:text-popover-foreground";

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
      <label htmlFor={id} className="shrink-0 text-sm font-medium max-md:text-[15px] max-md:font-normal">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className={SELECT}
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

function FilterCheck({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Label className="flex h-12 items-center justify-between max-md:text-[15px] max-md:font-normal md:h-9">
      {label}
      <Checkbox
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        className="size-[18px] max-md:size-6 max-md:rounded-md"
      />
    </Label>
  );
}

interface FilterChipsProps {
  label: string;
  value: string | null;
  options: Option[];
  onChange: (value: string | null) => void;
}

/** One of a few values, all in sight; pressing the chosen one clears it */
function FilterChips({ label, value, options, onChange }: FilterChipsProps) {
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
            className="h-[34px] min-w-[34px] px-2.5"
            onClick={() => onChange(value === optionValue ? null : optionValue)}
          >
            {optionLabel}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** The same on a phone, in the look of the play form */
function PhoneChoice({ label, unit, value, options, onChange, className }: FilterChipsProps & { unit?: string; className?: string }) {
  const id = useId();
  return (
    <section role="group" aria-labelledby={id} className="space-y-3">
      <h3 id={id} className={PHONE_HEADING}>
        {label} {unit && <span className="text-sm font-normal text-muted-foreground">{unit}</span>}
      </h3>
      <div className={cn(SEGMENTS, className)}>
        {options.map(([optionValue, optionLabel]) => (
          <button
            key={optionValue}
            type="button"
            aria-pressed={value === optionValue}
            className={SEGMENT}
            onClick={() => onChange(value === optionValue ? null : optionValue)}
          >
            {optionLabel}
          </button>
        ))}
      </div>
    </section>
  );
}

function PhoneRows({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className={cn(PHONE_HEADING, "pb-1")}>
        {title}
      </h3>
      <div className="*:border-b *:border-border">{children}</div>
    </section>
  );
}

/** Under a heading that says minutes, so the four fit on one row */
const PHONE_TIMES: Record<keyof typeof TIME_OPTIONS, string> = {
  quick: "Up to 30",
  medium: "31–60",
  long: "61–120",
  epic: "Over 120",
};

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
  phone = false,
}: Omit<FiltersProps, "matches"> & { phone?: boolean }) {
  const names = useMemo(
    () => ({
      category: namesIn(games, "categories", filters.category),
      mechanic: namesIn(games, "mechanics", filters.mechanic),
      designer: namesIn(games, "designers", filters.designer),
    }),
    [games, filters.category, filters.mechanic, filters.designer]
  );

  const players: FilterChipsProps = {
    label: "Players",
    value: filters.players,
    options: PLAYER_OPTIONS.map((n) => [n, n]),
    onChange: (players) => onChange({ players: players as ListFilters["players"] }),
  };
  const time: FilterChipsProps = {
    label: "Time",
    value: filters.time,
    options: Object.entries(phone ? PHONE_TIMES : TIME_CHIPS),
    onChange: (time) => onChange({ time: time as ListFilters["time"] }),
  };
  const weight: FilterChipsProps = {
    label: "Weight",
    value: filters.weight,
    options: Object.entries(WEIGHT_OPTIONS).map(([value, { label }]) => [value, label.split(" (")[0]]),
    onChange: (weight) => onChange({ weight: weight as ListFilters["weight"] }),
  };
  const rows = (
    <>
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
          <FilterCheck label="Never played" checked={filters.neverPlayed} onChange={(neverPlayed) => onChange({ neverPlayed })} />
        )}
        {canFilterLent && (
          <FilterCheck label="Lent out" checked={filters.lent} onChange={(lent) => onChange({ lent })} />
        )}
        {canFilterPrevious && (
          <FilterCheck label="Previously owned" checked={filters.previous} onChange={(previous) => onChange({ previous })} />
        )}
    </>
  );

  if (phone)
    return (
      <>
        <PhoneChoice {...players} />
        <PhoneChoice {...time} unit="minutes" />
        <PhoneChoice {...weight} className="grid-flow-row grid-cols-2" />
        <PhoneRows title="More filters">{rows}</PhoneRows>
      </>
    );
  return (
    <div className="space-y-4">
      <FilterChips {...players} />
      <FilterChips {...time} />
      <FilterChips {...weight} />
      <div>{rows}</div>
    </div>
  );
}

/** The order, on a phone: wider windows have a menu for it (SortMenu) */
function SortFields({ view, options, onChange, canGroup, largeCovers, onLargeCovers }: SortProps) {
  const id = useId();
  const Direction = view.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <PhoneRows title="Sort">
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="mr-auto shrink-0 text-[15px]">
          Sort by
        </label>
        <select
          id={id}
          value={view.sort}
          onChange={(e) => {
            const sort = e.target.value as SortKey;
            onChange({ sort, dir: naturalDirection(sort) });
          }}
          className={SELECT}
        >
          {sortChoices(view.sort, options).map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          className="h-10 rounded-lg px-3"
          onClick={() => onChange({ dir: view.dir === "asc" ? "desc" : "asc" })}
        >
          <Direction className="size-4" aria-hidden />
          <span>
            <span className="sr-only">Order:</span> {view.dir === "asc" ? "Ascending" : "Descending"}
          </span>
        </Button>
      </div>
      {canGroup && (
        <FilterCheck
          label="Group by base game"
          checked={view.grouped}
          onChange={(grouped) => onChange({ grouped })}
        />
      )}
      {largeCovers !== null && (
        // The narrowest always show two covers to a row
        <div className="max-sm:hidden">
          <FilterCheck label="Larger covers" checked={largeCovers} onChange={onLargeCovers} />
        </div>
      )}
    </PhoneRows>
  );
}

/** The filter button and its panel; on a phone a full screen, with the order too */
export function FilterPopover({ sort, ...props }: FiltersProps & { sort: SortProps }) {
  const [open, setOpen] = useState(false);
  const { isMobile } = useSidebar();
  const title = useRef<HTMLHeadingElement>(null);
  const count = activeFilters(props.filters).length;

  const trigger = (
    <Button
      variant="ghost"
      className="max-md:relative h-10 min-w-10 px-2 md:h-9 xl:px-3"
      aria-label={count ? `Filters (${count})` : isMobile ? "Filters and order" : "Filters"}
      title="Filter"
    />
  );
  const face = (
    <>
      <ListFilterIcon className="size-4" />
      <span className="hidden xl:inline">Filter</span>
      {count > 0 && (
        <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground max-md:absolute max-md:-top-0.5 max-md:right-0">
          {count}
        </span>
      )}
    </>
  );
  const note = "Games with no data for a filter are left out.";
  const actions = (
    <>
      <Button variant="ghost" disabled={!count} onClick={() => props.onChange(NO_FILTERS)}>
        Clear
      </Button>
      <Button onClick={() => setOpen(false)}>
        Show {props.matches} game{props.matches !== 1 ? "s" : ""}
      </Button>
    </>
  );

  if (isMobile) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={trigger}>{face}</DialogTrigger>
        {/* Not on the first field, as a form: nothing has to be filled in */}
        <DialogContent fullOnPhone initialFocus={title} aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle ref={title} tabIndex={-1} className="outline-none!">
              Filter and sort
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="gap-7!">
            <FilterFields {...props} phone />
            <SortFields {...sort} />
            <p className="text-[13px] text-muted-foreground">{note}</p>
          </DialogBody>
          <DialogFooter>{actions}</DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{face}</PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Filters"
        className="max-h-(--available-height) w-[min(21.25rem,calc(100vw-1rem))] overflow-y-auto rounded-xl p-3"
      >
        <FilterFields {...props} />
        <p className="mt-3 text-xs text-muted-foreground">{note}</p>
        <div className="mt-3 flex justify-between gap-2 border-t border-border pt-3">{actions}</div>
      </PopoverContent>
    </Popover>
  );
}

export function unknownNote(unknown: number) {
  return `${unknown} game${unknown === 1 ? "" : "s"} left out: no data for these filters`;
}

/** The one way to say how much a search or the filters leave */
export const countOf = (matches: number, total: number) => `${matches} of ${total}`;

/**
 * What is narrowing the list, how much is left, and a way out. On a phone the
 * header has the count, so this is one line of filters that scrolls sideways,
 * and a search alone needs no line
 */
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
  const chips = activeFilters(filters);
  return (
    <div className={cn(pageWidth(), chips.length === 0 && "max-md:hidden", "pb-2 text-xs text-muted-foreground max-md:text-sm md:flex md:flex-wrap md:items-center md:gap-2 print:hidden")}>
      <span role="status" className="max-md:hidden">
        {countOf(matches, total)} game{total !== 1 ? "s" : ""}
      </span>
      <div className="max-md:scroll-row max-md:-mx-4 max-md:px-4 md:contents">
        {chips.map(({ key, label }) => (
          <Badge key={key} variant="secondary" className="max-md:h-10 max-md:gap-2 max-md:px-3.5 max-md:text-sm max-md:[&>svg]:size-4" render={<button type="button" aria-label={`Remove filter ${label}`} onClick={() => onChange({ [key]: NO_FILTERS[key] })} />}>
            {label}
            <X />
          </Badge>
        ))}
        <Button variant="link" size="sm" className={cn("h-auto px-1 text-xs max-md:h-10 max-md:px-2 max-md:text-sm", chips.length < 2 && "max-md:hidden")} onClick={onClearAll}>
          Clear all
        </Button>
      </div>
      {unknown > 0 && <span className="text-warning max-md:mt-1 max-md:block">{unknownNote(unknown)}</span>}
    </div>
  );
}
