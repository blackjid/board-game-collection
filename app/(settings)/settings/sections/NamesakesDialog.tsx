"use client";

import { useEffect, useState } from "react";

import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch, settleEach } from "@/lib/api-client";
import { formatDay } from "@/lib/format-day";
import { labelPlayers } from "@/lib/player-name";
import { counted, onFormSubmit } from "@/lib/utils";
import type { GamePlayData } from "@/types/play";
import type { PlayerData } from "@/types/player";

/** "Azul with Diego, Catan with Nora and Sam": a reminder of who this is */
function LastPlays({ player }: { player: PlayerData }) {
  const [plays, setPlays] = useState<GamePlayData[]>([]);
  useEffect(() => {
    let gone = false;
    apiFetch<{ plays?: GamePlayData[] }>(`/api/plays?playerId=${encodeURIComponent(player.id)}&limit=2`)
      .then(({ plays = [] }) => !gone && setPlays(plays))
      .catch(() => {}); // only a help
    return () => {
      gone = true;
    };
  }, [player.id]);

  if (!plays.length) return null;
  const text = plays.map((play) => {
    const others = play.players.filter((p) => p.playerId !== player.id).map((p) => p.label ?? p.name);
    const game = play.game?.name ?? "Unknown game";
    return others.length ? `${game} with ${new Intl.ListFormat("en").format(others)}` : game;
  });
  return <p className="text-muted-foreground [overflow-wrap:anywhere]">{text.join("; ")}</p>;
}

type Names = Pick<PlayerData, "firstName" | "lastName">;

/** Gives players of the same name a first or last name. Mounted while it is open */
export function NamesakesDialog({
  players,
  groups,
  onMerge,
  onClose,
  onSaved,
}: {
  /** Everyone, oldest first: a full name can also be another's display name */
  players: PlayerData[];
  groups: PlayerData[][];
  onMerge: (player: PlayerData) => void;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  // Only what was typed, so that a merge or a save behind it is seen
  const [typed, setTyped] = useState<Record<string, Partial<Names>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const edited = players.map((player) => {
    const names = { firstName: player.firstName, lastName: player.lastName, ...typed[player.id] };
    return {
      ...player,
      firstName: names.firstName?.trim() || null,
      lastName: names.lastName?.trim() || null,
    };
  });
  const labels = labelPlayers(edited);
  const changed = edited.filter(
    (player, i) => player.firstName !== players[i].firstName || player.lastName !== players[i].lastName
  );

  const save = async () => {
    if (saving || !changed.length) return;
    setSaving(true);
    setError(null);
    const { failed, error } = await settleEach(changed, ({ id, firstName, lastName }) =>
      apiFetch(`/api/players/${id}`, { method: "PATCH", body: { firstName, lastName } })
    );
    await onSaved();
    if (!failed.length) return onClose();
    setError(error);
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent fullOnPhone>
        <DialogHeader>
          <DialogTitle>Players with the same name</DialogTitle>
          <DialogDescription>A first or last name tells them apart everywhere.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(save)} className="grid gap-4">
          <DialogBody className="md:-mx-1 md:max-h-[60vh] md:overflow-y-auto md:px-1">
            <div className="space-y-6">
              {groups.map((group) => (
                <section key={group[0].id} aria-label={group[0].displayName}>
                  <h3 className="mb-1 text-base font-semibold [overflow-wrap:anywhere]">{group[0].displayName}</h3>
                  <ul className="divide-y divide-border">
                    {group.map((player) => {
                      const label = labels.get(player.id)!;
                      const field = (key: keyof Names, name: string) => (
                        <Input
                          aria-label={`${name} of ${labelOf(player, players)}`}
                          placeholder={name}
                          maxLength={100}
                          value={typed[player.id]?.[key] ?? player[key] ?? ""}
                          onChange={(e) =>
                            setTyped({ ...typed, [player.id]: { ...typed[player.id], [key]: e.target.value } })
                          }
                        />
                      );
                      return (
                        <li key={player.id} className="space-y-2 py-3.5 text-sm">
                          <div>
                            <p className="flex justify-between gap-3">
                              <span className="min-w-0 [overflow-wrap:anywhere]">
                                Shown as <span className="font-semibold">{label}</span>
                              </span>
                              <span className="shrink-0 text-muted-foreground">
                                {counted(player.playCount ?? 0, "play")}
                                {player.lastPlayed && `, last ${formatDay(new Date(player.lastPlayed))}`}
                              </span>
                            </p>
                            <LastPlays player={player} />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {field("firstName", "First name")}
                            {field("lastName", "Last name")}
                          </div>
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="h-8 px-0 max-md:h-10"
                            disabled={saving}
                            aria-label={`Merge ${labelOf(player, players)} into…`}
                            onClick={() => onMerge(player)}
                          >
                            Same person? Merge into…
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              <ErrorNote error={error} fallback="Failed to save the names" />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !changed.length}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** As saved: a field must not change its own name while it is typed in */
const labelOf = (player: PlayerData, players: PlayerData[]) => labelPlayers(players).get(player.id)!;
