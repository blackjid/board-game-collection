"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiFetch } from "@/lib/api-client";
import { formatDay } from "@/lib/format-day";
import { counted, onFormSubmit } from "@/lib/utils";
import type { GuestData, TrackGuestInput } from "@/types/player";

const NEW = "new";

/** Who a guest is, asked only when a player has the same name */
function WhoIsIt({
  guest,
  value,
  onChange,
}: {
  guest: GuestData;
  value: string | undefined;
  onChange: (value: string) => void;
}) {
  const id = `who-${guest.plays[0].rowId}`;
  const items = [
    ...guest.namesakes.map((p) => ({ value: p.id, label: `The player ${p.name}` })),
    { value: NEW, label: "Someone else: a new player" },
  ];
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>There is already a player named {guest.name}. Who is this?</Label>
      <Select items={items} value={value ?? null} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="Choose" />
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
}

/** One guest's plays, to leave out those of somebody else with the name */
function WhichPlays({
  guest,
  left,
  onChange,
}: {
  guest: GuestData;
  /** Rows left out */
  left: Set<string>;
  onChange: (left: Set<string>) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-medium">Plays</legend>
      <p className="mb-1 text-sm text-muted-foreground">
        If two people were called {guest.name}, untick the plays of the other one.
      </p>
      <ul className="divide-y divide-border">
        {guest.plays.map((play) => (
          <li key={play.rowId}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm">
              <Checkbox
                checked={!left.has(play.rowId)}
                onCheckedChange={(checked) => {
                  const next = new Set(left);
                  if (checked) next.delete(play.rowId);
                  else next.add(play.rowId);
                  onChange(next);
                }}
              />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="font-medium">{play.gameName}</span>
                {play.others.length > 0 && (
                  <span className="block text-muted-foreground">with {play.others.join(", ")}</span>
                )}
              </span>
              <span className="shrink-0 text-muted-foreground">{formatDay(new Date(play.playedAt))}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

/**
 * Makes guests tracked players, with their past plays. `guests` are known, or
 * one is looked up by its name. Mounted while it is open.
 */
export function TrackGuestsDialog({
  guests: known,
  name,
  onClose,
  onTracked,
}: {
  onClose: () => void;
  onTracked: () => void;
} & ({ guests: GuestData[]; name?: undefined } | { name: string; guests?: undefined })) {
  const [found, setFound] = useState<GuestData[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [who, setWho] = useState<Record<string, string>>({});
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const guests = known ?? found;
  const one = guests?.length === 1 ? guests[0] : null;

  const load = useCallback(() => {
    if (name === undefined) return;
    apiFetch<{ guests: GuestData[] }>(`/api/players/guests?name=${encodeURIComponent(name)}`)
      .then((data) => {
        setFound(data.guests);
        setLoadError(data.guests.length ? null : `${name} is no longer a guest. Reload the page.`);
      })
      .catch(setLoadError);
  }, [name]);
  useEffect(load, [load]);

  const save = async () => {
    if (!guests || saving) return;
    const unclear = guests.find((g) => g.namesakes.length > 0 && !who[g.key]);
    if (unclear) return setError(`Choose who ${unclear.name} is`);
    if (one && left.size === one.plays.length) return setError("Choose at least one play");

    setSaving(true);
    setError(null);
    try {
      const { skipped } = await apiFetch<{ skipped: number }>("/api/players/guests", {
        method: "POST",
        body: {
          guests: guests.map((guest): TrackGuestInput => ({
            name: guest.name,
            ...(who[guest.key] && { playerId: who[guest.key] === NEW ? null : who[guest.key] }),
            ...(one && left.size > 0 && {
              rowIds: guest.plays.map((p) => p.rowId).filter((id) => !left.has(id)),
            }),
          })),
        },
      });
      if (skipped > 0) {
        toast.info(`${counted(skipped, "play")} still ${skipped === 1 ? "has" : "have"} a guest`, {
          description: "The same player would have been in them twice.",
        });
      }
      onTracked();
      onClose();
    } catch (error) {
      setError(error);
      setSaving(false);
    }
  };

  const title = `Track ${one?.name ?? name ?? counted(guests!.length, "guest")}`;

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent fullOnPhone>
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">{title}</DialogTitle>
          <DialogDescription>
            {one || name ? "This guest becomes a player" : "These guests become players"}. The plays so far
            count in the statistics.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(save)} className="grid gap-4">
          <DialogBody>
            <div className="space-y-5">
              {!guests && !loadError && (
                <p className="appear-late py-6 text-center text-sm text-muted-foreground">Loading plays...</p>
              )}
              <ErrorNote error={loadError} fallback="Failed to load the plays" onRetry={load} />
              {one && one.namesakes.length > 0 && (
                <WhoIsIt
                  guest={one}
                  value={who[one.key]}
                  onChange={(value) => setWho({ ...who, [one.key]: value })}
                />
              )}
              {one && <WhichPlays guest={one} left={left} onChange={setLeft} />}
              {guests && !one && guests.length > 0 && (
                <ul className="divide-y divide-border">
                  {guests.map((guest) => (
                    <li key={guest.key} className="space-y-3 py-3">
                      <p className="flex justify-between gap-3 text-[15px]">
                        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{guest.name}</span>
                        <span className="shrink-0 text-sm text-muted-foreground">
                          {counted(guest.plays.length, "play")}
                        </span>
                      </p>
                      {guest.namesakes.length > 0 && (
                        <WhoIsIt
                          guest={guest}
                          value={who[guest.key]}
                          onChange={(value) => setWho({ ...who, [guest.key]: value })}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <ErrorNote error={error} fallback="Failed to track guests" />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !guests?.length}>
              <span className="truncate">{saving ? "Saving..." : title}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
