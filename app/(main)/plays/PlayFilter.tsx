"use client";

import { useTransition } from "react";
import { ListFilter, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSyncedState } from "@/lib/hooks";
import type { PlayFilterOptions } from "@/types/play";

export interface PlayPageFilters {
  gameId?: string;
  playerId?: string;
}

/**
 * The filter is applied by the server, so it lives in the URL. The choice is
 * kept here too, so that a second one made before the answer keeps the first.
 */
export function usePlayFilters({ gameId, playerId }: PlayPageFilters) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [game, setGame] = useSyncedState(gameId);
  const [player, setPlayer] = useSyncedState(playerId);

  const setFilters = (next: PlayPageFilters) => {
    setGame(next.gameId);
    setPlayer(next.playerId);
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of [["game", next.gameId], ["player", next.playerId]] as const) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    startTransition(() => router.replace(query ? `/plays?${query}` : "/plays", { scroll: false }));
  };

  return { filters: { gameId: game, playerId: player }, setFilters, pending };
}

export function PlayFilter({
  filters,
  setFilters,
  pending,
  options,
  you,
}: ReturnType<typeof usePlayFilters> & {
  options: PlayFilterOptions;
  /** The player the user is linked to */
  you?: string | null;
}) {
  const mine = !!you && filters.playerId === you;
  // First, where the reader looks for themself
  const players = [...options.players]
    .sort((a, b) => Number(b.id === you) - Number(a.id === you))
    .map((p) => (p.id === you ? { ...p, name: `${p.name} (you)` } : p));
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
        {pending ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : (
          <ListFilter className="size-4" aria-hidden />
        )}
        <span className="max-lg:sr-only">Filter</span>
        {active > 0 && (
          <span className="text-muted-foreground">
            {active}
            <span className="sr-only"> active</span>
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3" aria-busy={pending}>
        {/* First: after them, it would add a gap below the last field */}
        <p role="status" className="sr-only">
          {pending ? "Applying filters" : ""}
        </p>
        {you && (
          <Button
            variant={mine ? "default" : "secondary"}
            size="sm"
            aria-pressed={mine}
            className="w-full max-md:h-10"
            onClick={() => setFilters({ ...filters, playerId: mine ? undefined : you })}
          >
            My plays
          </Button>
        )}
        {field("Game", "gameId", "Any game", options.games)}
        {field("Player", "playerId", "Anyone", players)}
        {active > 0 && (
          <Button variant="outline" size="sm" className="w-full" onClick={() => setFilters({})}>
            Clear filters
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
