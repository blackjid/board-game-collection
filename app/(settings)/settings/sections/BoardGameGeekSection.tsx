"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorNote } from "@/components/ErrorNote";
import { QueueBanner } from "@/components/home/QueueBanner";
import { useScrapeQueue } from "@/components/home/scrape-queue";
import { apiFetch, explainBggError } from "@/lib/api-client";
import type { BggComparison } from "@/lib/bgg-import";
import { MAX_BULK_GAMES, updateListGames } from "@/lib/collection-requests";
import { toastError } from "@/lib/toast-error";
import { onFormSubmit } from "@/lib/utils";

interface CollectionStatus {
  collectionId: string | null;
  bggUsername: string | null;
  total: number;
  withoutDetails: number;
}

type ListedGame = BggComparison["missing"][number];

const count = (n: number) => `${n} game${n !== 1 ? "s" : ""}`;

function GameChecklist({
  title,
  hint,
  games,
  selected,
  disabled,
  onChange,
}: {
  title: string;
  hint: string;
  games: ListedGame[];
  selected: Set<string>;
  disabled: boolean;
  /** Tick or untick these */
  onChange: (ids: string[], ticked: boolean) => void;
}) {
  if (games.length === 0) return null;
  const ticked = games.filter((game) => selected.has(game.id)).length;
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium text-foreground">
        {title} ({games.length})
      </legend>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div className="rounded-lg border border-border">
        <label className="flex items-center gap-3 border-b border-border px-3 py-2 text-sm text-muted-foreground cursor-pointer">
          <Checkbox
            checked={ticked === games.length}
            indeterminate={ticked > 0 && ticked < games.length}
            disabled={disabled}
            onCheckedChange={() => onChange(games.map((g) => g.id), ticked < games.length)}
          />
          Select all
        </label>
        <ul className="max-h-80 overflow-y-auto py-1">
          {games.map((game) => (
            <li key={game.id}>
              <label className="flex items-center gap-3 px-3 py-1.5 text-sm cursor-pointer hover:bg-muted/50">
                <Checkbox
                  checked={selected.has(game.id)}
                  disabled={disabled}
                  onCheckedChange={(checked) => onChange([game.id], checked === true)}
                />
                <span className="min-w-0 break-words">
                  {game.name}
                  {game.yearPublished && (
                    <span className="text-muted-foreground"> ({game.yearPublished})</span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </fieldset>
  );
}

/**
 * The collection lives in the app. BoardGameGeek is asked only from here, and
 * only what an admin ticks is added.
 */
export function BoardGameGeekSection() {
  const router = useRouter();
  const [status, setStatus] = useState<CollectionStatus | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  // Null until typed in: shows the remembered name
  const [typedName, setTypedName] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [comparison, setComparison] = useState<BggComparison | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const queue = useScrapeQueue(true);

  const loadStatus = useCallback(
    () =>
      apiFetch<CollectionStatus>("/api/collection/import")
        .then((data) => {
          setStatus(data);
          setLoadError(null);
        })
        .catch(setLoadError),
    []
  );

  // Also as games leave the queue, with their details
  useEffect(() => {
    void loadStatus();
  }, [loadStatus, queue.queued]);

  if (!status) {
    return loadError ? (
      <ErrorNote error={loadError} fallback="Failed to load collection data" onRetry={() => void loadStatus()} />
    ) : (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        Loading collection data...
      </div>
    );
  }

  const username = typedName ?? status.bggUsername ?? "";
  const busy = checking || adding;

  const check = async () => {
    setChecking(true);
    setError(null);
    setComparison(null);
    try {
      const result = await apiFetch<BggComparison>("/api/collection/import", {
        method: "POST",
        body: { username },
      });
      setComparison(result);
      setSelected(new Set(result.missing.map((game) => game.id)));
    } catch (error) {
      setError(explainBggError(error));
    } finally {
      setChecking(false);
    }
  };

  const tick = (ids: string[], ticked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (ticked ? next.add(id) : next.delete(id)));
      return next;
    });

  const add = async () => {
    if (!comparison || !status.collectionId) return;
    const chosen = [...comparison.missing, ...comparison.previouslyOwned].filter((game) =>
      selected.has(game.id)
    );
    setAdding(true);
    setError(null);
    let added = 0;
    try {
      for (let i = 0; i < chosen.length; i += MAX_BULK_GAMES) {
        const part = chosen.slice(i, i + MAX_BULK_GAMES);
        await updateListGames(
          status.collectionId,
          "add",
          part.map(({ id, ...game }) => ({ gameId: id, ...game }))
        );
        added += part.length;
        // Added ones leave the lists, so a retry sends only the rest
        const done = new Set(part.map((game) => game.id));
        const rest = (games: ListedGame[]) => games.filter((game) => !done.has(game.id));
        setComparison(
          (current) =>
            current && {
              ...current,
              missing: rest(current.missing),
              previouslyOwned: rest(current.previouslyOwned),
              here: current.here + done.size,
            }
        );
        tick([...done], false);
      }
      toast.success(`${count(added)} added`);
    } catch (error) {
      setError(error);
    } finally {
      setAdding(false);
    }
    if (added > 0) {
      router.refresh();
      void loadStatus();
      // Their details were queued: start following them
      void queue.refresh();
    }
  };

  const queueRequest = async (path: string, fallback: string) => {
    try {
      await apiFetch(path, { method: "POST" });
      await queue.refresh();
    } catch (error) {
      toastError(error, fallback);
    }
  };

  const nothingNew =
    comparison && comparison.missing.length === 0 && comparison.previouslyOwned.length === 0;

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-foreground">BoardGameGeek</h2>
        <p className="text-muted-foreground text-sm mt-1">
          Your collection is kept in this app. BoardGameGeek supplies game details, and games to
          import when you ask.
        </p>
      </div>

      <Card className="gap-0">
        <CardHeader className="border-b border-border">
          <CardTitle className="text-lg">Import games</CardTitle>
          <CardDescription>
            Find games on a BoardGameGeek account that are missing here. You choose which to add.
            Nothing is removed here, and nothing is sent to BoardGameGeek.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6 space-y-4">
          <form
            onSubmit={onFormSubmit(() => void check())}
            className="flex flex-col sm:flex-row sm:items-end gap-3 max-w-xl"
          >
            <div className="flex-1 space-y-2">
              <Label htmlFor="bgg-username">BoardGameGeek username</Label>
              <Input
                id="bgg-username"
                maxLength={100}
                autoComplete="off"
                value={username}
                disabled={busy}
                onChange={(e) => {
                  setTypedName(e.target.value);
                  // The list on screen is another account's
                  setComparison(null);
                }}
              />
            </div>
            <Button type="submit" disabled={busy || !username.trim()}>
              {checking ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              {checking ? "Checking..." : "Find Missing Games"}
            </Button>
          </form>

          {checking && (
            <p role="status" className="text-sm text-muted-foreground">
              Asking BoardGameGeek… this can take a minute.
            </p>
          )}
          <ErrorNote error={error} fallback="Import failed" />

          {comparison && (
            <div className="space-y-4">
              {!comparison.complete && (
                <p className="flex items-start gap-2 text-sm text-warning">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                  BoardGameGeek sent only part of the list. Check again later for the rest.
                </p>
              )}
              {nothingNew ? (
                <p role="status" className="flex items-center gap-2 text-sm text-foreground">
                  <CheckCircle className="size-4 text-success" />
                  {comparison.here === 0
                    ? "This account lists no owned games."
                    : `Nothing to add: ${comparison.here === 1 ? "its game is" : `all ${comparison.here} games are`} here already.`}
                </p>
              ) : (
                <>
                  <GameChecklist
                    title="Missing here"
                    hint="On BoardGameGeek, but not in your collection."
                    games={comparison.missing}
                    selected={selected}
                    disabled={adding}
                    onChange={tick}
                  />
                  <GameChecklist
                    title="Previously owned here"
                    hint="You marked these as no longer owned. Tick one only if you have it again."
                    games={comparison.previouslyOwned}
                    selected={selected}
                    disabled={adding}
                    onChange={tick}
                  />
                  <Button onClick={() => void add()} disabled={adding || selected.size === 0}>
                    {adding ? "Adding..." : `Add ${count(selected.size)}`}
                  </Button>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden">
        <CardHeader className="border-b border-border">
          <CardTitle className="text-lg">Game details</CardTitle>
          <CardDescription>
            Images, ratings and player counts are fetched when a game is added, then refreshed from
            time to time.
          </CardDescription>
        </CardHeader>
        <QueueBanner
          queue={queue.store}
          onStop={() => void queueRequest("/api/scrape-status", "Failed to stop")}
        />
        <CardContent className="pt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-foreground">
            {status.total === 0
              ? "No games yet."
              : status.withoutDetails === 0
                ? `${status.total === 1 ? "The game has" : `All ${status.total} games have`} details.`
                : `${status.withoutDetails} of ${count(status.total)} without details.`}
          </p>
          {status.withoutDetails > 0 && !queue.queued && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void queueRequest("/api/games/scrape-active", "Failed to fetch details")}
            >
              Fetch Missing Details
            </Button>
          )}
          <ErrorNote error={loadError} fallback="Failed to refresh" onRetry={() => void loadStatus()} />
        </CardContent>
      </Card>
    </div>
  );
}
