"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { ContributorSelector, type Contributor } from "@/components/ContributorSelector";
import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { apiFetch, explainBggError } from "@/lib/api-client";
import type { BggPlaysPreview, ListedBggPlay } from "@/lib/bgg-plays";
import { formatDay } from "@/lib/format-day";
import { playerNameKey } from "@/lib/player-name";
import { counted } from "@/lib/utils";
import { SettingGroup } from "../SettingsPage";
import { ImportChecklist } from "./ImportChecklist";

const listed = ({ id, game, date, count, players, incomplete }: ListedBggPlay) => ({
  id,
  label: game,
  detail: (
    <>
      {count > 1 && `×${count}`}
      <span className="block text-xs">
        {[formatDay(new Date(date)), players.join(", ") || "No players", incomplete && "Not finished"]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </>
  ),
});

/** Old plays from a BoardGameGeek account: looked at first, then the ticked ones are saved */
export function ImportPlays({ username, onImported }: { username: string; onImported: () => void }) {
  const [busy, setBusy] = useState<"checking" | "importing" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [preview, setPreview] = useState<BggPlaysPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [people, setPeople] = useState<Map<string, Contributor | null>>(new Map());

  const check = async () => {
    setBusy("checking");
    setError(null);
    setPreview(null);
    try {
      const found = await apiFetch<BggPlaysPreview>("/api/plays/import/preview", {
        method: "POST",
        body: { username },
      });
      setPreview(found);
      setSelected(new Set(found.plays.filter((play) => !play.maybeHere).map((play) => play.id)));
      setPeople(new Map(found.people.map(({ name, player }) => [name, player])));
    } catch (error) {
      setError(explainBggError(error));
    } finally {
      setBusy(null);
    }
  };

  const tick = (ids: string[], ticked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (ticked ? next.add(id) : next.delete(id)));
      return next;
    });

  const save = async () => {
    setBusy("importing");
    setError(null);
    try {
      const { plays } = await apiFetch<{ plays: number }>("/api/plays/import", {
        method: "POST",
        body: {
          username,
          ids: [...selected],
          people: Object.fromEntries([...people].flatMap(([name, player]) => (player ? [[name, player.id]] : []))),
        },
      });
      toast.success(`${counted(plays, "play")} imported`);
      setPreview(
        (current) =>
          current && {
            ...current,
            plays: current.plays.filter((play) => !selected.has(play.id)),
            here: current.here + selected.size,
          }
      );
      setSelected(new Set());
      onImported();
    } catch (error) {
      setError(explainBggError(error));
    } finally {
      setBusy(null);
    }
  };

  const chosen = preview?.plays.filter((play) => selected.has(play.id)) ?? [];
  const total = chosen.reduce((sum, play) => sum + play.count, 0);
  // Only who is in a ticked play matters
  const named = new Set(chosen.flatMap((play) => play.players.map(playerNameKey)));
  const who = preview?.people.filter(({ name }) => named.has(playerNameKey(name))) ?? [];

  return (
    <SettingGroup
      title="Import plays"
      help="Bring the plays logged on that account here. You see them first and choose. Nothing is sent to BoardGameGeek."
      control={
        <Button
          variant="outline"
          className="max-md:h-10"
          disabled={!!busy || !username}
          onClick={() => void check()}
        >
          {busy === "checking" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
          {busy === "checking" ? "Checking..." : "Find plays"}
        </Button>
      }
    >
      <ErrorNote error={error} fallback="Import failed" />
      {preview && (
        <div className="space-y-5">
          {(!preview.complete || preview.undated > 0) && (
            <p className="flex items-start gap-2 text-sm text-warning">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {preview.undated > 0
                ? `${counted(preview.undated, "play")} without a date left out.`
                : "BoardGameGeek sent only part of the plays. Check again later for the rest."}
            </p>
          )}
          {preview.plays.length === 0 ? (
            <p role="status" className="flex items-center gap-2 text-sm">
              <CheckCircle className="size-4 text-success" aria-hidden />
              {preview.here === 0 ? "No public plays on this account." : "Nothing to import: all its plays are here."}
            </p>
          ) : (
            <>
              <ImportChecklist
                title="Not here yet"
                hint={
                  preview.plays.some((play) => play.count > 1)
                    ? "Tick what to import. ×2 or more: one entry that stands for that many plays."
                    : "Tick what to import."
                }
                items={preview.plays.filter((play) => !play.maybeHere).map(listed)}
                selected={selected}
                disabled={!!busy}
                onChange={tick}
              />
              <ImportChecklist
                title="Maybe here already"
                hint="The same game was logged here on the same day. Tick one only if it is another play."
                items={preview.plays.filter((play) => play.maybeHere).map(listed)}
                selected={selected}
                disabled={!!busy}
                onChange={tick}
              />
              {who.length > 0 && (
                <fieldset className="min-w-0 space-y-2" disabled={!!busy}>
                  <legend className="text-sm font-medium">Who is who</legend>
                  <p className="text-xs text-muted-foreground">
                    Choose the player for each name. A guest keeps the name, without statistics.
                  </p>
                  <ul className="space-y-2">
                    {who.map(({ name }, i) => (
                      <li key={name} className="flex items-center gap-3">
                        <label htmlFor={`bgg-person-${i}`} className="min-w-0 flex-1 truncate text-sm sm:flex-none sm:w-40">
                          {name}
                        </label>
                        <ContributorSelector
                          id={`bgg-person-${i}`}
                          noneLabel="Guest"
                          value={people.get(name) ?? null}
                          onChange={(player) => setPeople((current) => new Map(current).set(name, player))}
                          disabled={!!busy}
                          className="w-48 max-md:h-10"
                        />
                      </li>
                    ))}
                  </ul>
                </fieldset>
              )}
              <Button className="max-md:h-10" onClick={() => void save()} disabled={!!busy || total === 0}>
                {busy === "importing" ? "Importing..." : `Import ${counted(total, "play")}`}
              </Button>
            </>
          )}
        </div>
      )}
    </SettingGroup>
  );
}
