"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";

import { ErrorNote } from "@/components/ErrorNote";
import { TrackGuestsDialog } from "@/components/TrackGuestsDialog";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/format-day";
import { useRowSelection } from "@/lib/hooks";
import { counted } from "@/lib/utils";
import type { GuestData } from "@/types/player";
import { Initial, ListMenu, ListRow } from "../ListRow";
import { SettingsPage } from "../SettingsPage";

/** What one request may hold (app/api/players/guests) */
const MAX_GUESTS = 200;

/** "Azul, Catan and 3 more" */
function gamesOf(guest: GuestData) {
  const games = [...new Set(guest.plays.map((p) => p.gameName))];
  const more = games.length - 3;
  return more > 0 ? `${games.slice(0, 3).join(", ")} and ${more} more` : games.join(", ");
}

export function GuestsList({
  tabs,
  guests,
  error,
  onReload,
}: {
  tabs: React.ReactNode;
  guests: GuestData[] | null;
  error: unknown;
  onReload: () => Promise<void>;
}) {
  const [tracking, setTracking] = useState<GuestData[] | null>(null);
  const items = guests ?? [];
  const { selectedCount, selectedItems, toggleItem, toggleAll, clearSelection, setSelection, isSelected } =
    useRowSelection({ items, getItemId: (guest) => guest.key });
  const tooMany = selectedCount > MAX_GUESTS;

  return (
    <SettingsPage
      title="Players"
      description="Names in your plays without statistics. Track those who come back."
      selection={{
        count: selectedCount,
        total: items.length,
        onToggleAll: toggleAll,
        onClear: clearSelection,
        actions: (
          <Button
            size="sm"
            disabled={tooMany}
            title={tooMany ? `At most ${MAX_GUESTS} at once` : undefined}
            onClick={() => setTracking(selectedItems)}
          >
            {tooMany ? `At most ${MAX_GUESTS}` : "Track"}
          </Button>
        ),
      }}
      actions={items.length > 0 && <ListMenu onSelectAll={() => setSelection(items.map((g) => g.key))} />}
    >
      {tabs}
      <ErrorNote error={error} fallback="Failed to load guests" onRetry={onReload} />
      {!guests && !error && (
        <p className="appear-late py-12 text-center text-muted-foreground">Loading guests...</p>
      )}
      {items.map((guest) => (
        <ListRow
          key={guest.key}
          leading={<Initial name={guest.name} />}
          name={<span className="truncate">{guest.name}</span>}
          details={
            guest.namesakes.length > 0 ? (
              <p className="text-warning">Same name as a player</p>
            ) : (
              <p className="truncate">{gamesOf(guest)}</p>
            )
          }
          meta={
            <>
              <span className="w-20 text-right">{counted(guest.plays.length, "play")}</span>
              <span className="w-28 text-right max-sm:hidden" title="Last played">
                {formatDay(new Date(guest.plays[0].playedAt))}
              </span>
            </>
          }
          select={{
            label: `Select ${guest.name}`,
            checked: isSelected(guest.key),
            selecting: selectedCount > 0,
            onToggle: () => toggleItem(guest.key),
          }}
          menuLabel={`Actions for ${guest.name}`}
          actions={(Item) => (
            <Item onClick={() => setTracking([guest])}>
              <UserPlus className="size-4" />
              Track player
            </Item>
          )}
        />
      ))}
      {guests?.length === 0 && (
        <p className="border-t py-8 text-center text-sm text-muted-foreground">
          No guests. Everyone in your plays is a tracked player.
        </p>
      )}
      {tracking && (
        <TrackGuestsDialog
          guests={tracking}
          onClose={() => setTracking(null)}
          onTracked={() => {
            clearSelection();
            void onReload();
          }}
        />
      )}
    </SettingsPage>
  );
}
