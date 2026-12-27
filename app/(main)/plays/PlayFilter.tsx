"use client";

import { ListFilter } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PlayFilterOptions } from "@/types/play";

export interface PlayPageFilters {
  gameId?: string;
  playerId?: string;
}

/** The filter is applied by the server, so it lives in the URL */
export function useSetPlayFilters() {
  const router = useRouter();
  return ({ gameId, playerId }: PlayPageFilters) => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of [["game", gameId], ["player", playerId]] as const) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    router.replace(query ? `/plays?${query}` : "/plays", { scroll: false });
  };
}

export function PlayFilter({
  filters,
  options,
}: {
  filters: PlayPageFilters;
  options: PlayFilterOptions;
}) {
  const setFilters = useSetPlayFilters();
  const active = [filters.gameId, filters.playerId].filter(Boolean).length;

  const field = (label: string, key: keyof PlayPageFilters, any: string, list: PlayFilterOptions["games"]) => {
    const items = [{ value: "", label: any }, ...list.map((o) => ({ value: o.id, label: o.name }))];
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`play-filter-${key}`}>{label}</Label>
        <Select
          items={items}
          value={filters[key] ?? ""}
          onValueChange={(value) => setFilters({ ...filters, [key]: value || undefined })}
        >
          <SelectTrigger id={`play-filter-${key}`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };

  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost" size="sm" className="max-lg:min-w-10 max-md:h-10" />}
      >
        <ListFilter className="size-4" aria-hidden />
        <span className="max-lg:sr-only">Filter</span>
        {active > 0 && (
          <span className="text-muted-foreground">
            {active}
            <span className="sr-only"> active</span>
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        {field("Game", "gameId", "Any game", options.games)}
        {field("Player", "playerId", "Anyone", options.players)}
        {active > 0 && (
          <Button variant="outline" size="sm" className="w-full" onClick={() => setFilters({})}>
            Clear filters
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
