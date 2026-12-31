"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import type { GuestData } from "@/types/player";
import { GuestsList } from "./GuestsList";
import { PlayersList } from "./PlayersList";

type Tab = "players" | "guests";

/** The people in the plays: those who are tracked, and the guests */
export function PlayersSection() {
  const [tab, setTab] = useState<Tab>("players");
  // Read here, so that the tab can say how many there are
  const [guests, setGuests] = useState<GuestData[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(
    () =>
      apiFetch<{ guests?: GuestData[] }>("/api/players/guests")
        .then(({ guests = [] }) => {
          setGuests(guests);
          setError(null);
        })
        .catch(setError),
    []
  );
  useEffect(() => {
    void load();
  }, [load]);

  const tabs = (
    <div role="group" aria-label="Show" className="mb-4 flex w-fit rounded-lg bg-muted p-0.5">
      {(["players", "guests"] as const).map((value) => (
        <Button
          key={value}
          variant="ghost"
          size="sm"
          aria-pressed={tab === value}
          onClick={() => setTab(value)}
          className="rounded-md px-4 text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm max-md:h-10"
        >
          {value === "players" ? "Players" : "Guests"}
          {value === "guests" && !!guests?.length && (
            <span className="font-normal text-muted-foreground">{guests.length}</span>
          )}
        </Button>
      ))}
    </div>
  );

  return tab === "players" ? (
    // A deleted player's plays go back to being a guest's
    <PlayersList tabs={tabs} onChanged={load} />
  ) : (
    <GuestsList tabs={tabs} guests={guests} error={error} onReload={load} />
  );
}
