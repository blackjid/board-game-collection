"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Clock,
  Square,
  Loader2,
  ExternalLink,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { QueueStatus } from "@/lib/scrape-queue";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch, explainBggError } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import { useConfirm } from "@/components/useConfirm";

// True when saving would switch from one BGG account to another
function changesAccount(current: string | null | undefined, next: string) {
  const [a, b] = [current ?? "", next].map((name) => name.trim().toLowerCase());
  return a !== "" && b !== "" && a !== b;
}

interface SyncStatus {
  lastSync: {
    syncedAt: string;
    gamesFound: number;
    status: string;
    error?: string | null;
  } | null;
  bggUsername: string;
  /** No longer on BGG, waiting for confirmation */
  heldRemovals?: { id: string; name: string }[];
  stats: {
    total: number;
    active: number;
    scraped: number;
    unscrapedActive: number;
  };
}

interface Settings {
  bggUsername: string | null;
  syncSchedule: string;
  autoScrapeNewGames: boolean;
  lastScheduledSync: string | null;
}

const SCHEDULE_OPTIONS = [
  { value: "manual", label: "Off" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

export function CollectionSection() {
  const router = useRouter();
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [settings, setSettings] = useState<Settings>({
    bggUsername: null,
    syncSchedule: "manual",
    autoScrapeNewGames: false,
    lastScheduledSync: null,
  });
  const [usernameInput, setUsernameInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  // Failed sync or username change
  const [actionError, setActionError] = useState<unknown>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [showUsernameWarning, setShowUsernameWarning] = useState(false);
  const [showSyncDialog, setShowSyncDialog] = useState(false);
  const [syncDialogAutoScrape, setSyncDialogAutoScrape] = useState(true);

  // Queue status
  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);

  // Last username loaded from the server: refetches (polling) must not
  // overwrite what the user is typing
  const loadedUsernameRef = useRef("");

  const fetchData = useCallback(
    () =>
      Promise.all([
        apiFetch<SyncStatus>("/api/collection/import"),
        apiFetch<Settings>("/api/settings"),
      ])
        .then(([syncData, settingsData]) => {
          setLoadError(null);
          setSyncStatus(syncData);
          setSettings(settingsData);
          const previous = loadedUsernameRef.current;
          const next = settingsData.bggUsername || "";
          loadedUsernameRef.current = next;
          setUsernameInput((current) => (current === previous ? next : current));
        })
        .catch(setLoadError)
        .finally(() => setLoading(false)),
    []
  );

  // A failed poll keeps the last status: the actions that start or stop the
  // queue report their own errors
  const fetchQueueStatus = useCallback(
    () =>
      apiFetch<QueueStatus>("/api/scrape-status")
        .then((data) => {
          setQueueStatus(data);

          // If queue is processing, also refresh sync data
          if (data.isProcessing) {
            fetchData();
          }
        })
        .catch((error) => {
          console.error("Failed to fetch queue status:", error);
        }),
    [fetchData]
  );

  // Final numbers once the queue drains
  const queueBusy = !!queueStatus && (queueStatus.isProcessing || queueStatus.pendingCount > 0);
  const wasQueueBusy = useRef(false);
  useEffect(() => {
    if (wasQueueBusy.current && !queueBusy) {
      fetchData();
      router.refresh();
    }
    wasQueueBusy.current = queueBusy;
  }, [queueBusy, fetchData, router]);

  useEffect(() => {
    fetchData();
    fetchQueueStatus();
  }, [fetchData, fetchQueueStatus]);

  // Poll queue status while processing
  useEffect(() => {
    if (!queueStatus?.isProcessing && queueStatus?.pendingCount === 0) {
      return;
    }

    const interval = setInterval(fetchQueueStatus, 2000);
    return () => clearInterval(interval);
  }, [queueStatus?.isProcessing, queueStatus?.pendingCount, fetchQueueStatus]);

  const handleSyncClick = () => {
    setSyncDialogAutoScrape(settings.autoScrapeNewGames);
    setShowSyncDialog(true);
  };

  const handleSync = async (skipAutoScrape: boolean) => {
    setShowSyncDialog(false);
    setSyncing(true);
    setActionError(null);
    try {
      const result = await apiFetch<{ message: string }>("/api/collection/import", {
        method: "POST",
        body: { skipAutoScrape },
      });
      toast.success(result.message);
      router.refresh();
      await fetchQueueStatus();
    } catch (error) {
      setActionError(explainBggError(error));
    } finally {
      // Also after a failure: the server logs it as the last sync
      await fetchData();
      setSyncing(false);
    }
  };

  const held = syncStatus?.heldRemovals ?? [];
  const [confirm, confirmDialog] = useConfirm();

  const handleConfirmRemovals = async () => {
    const confirmed = await confirm({
      title: "Mark as previously owned?",
      description: `${held.length} game${held.length !== 1 ? "s" : ""} will be hidden from the collection and listed under "Previously owned". Nothing is deleted.`,
      confirmLabel: "Mark previously owned",
    });
    if (!confirmed) return;
    setSyncing(true);
    setActionError(null);
    try {
      const result = await apiFetch<{ message: string }>("/api/collection/import", {
        method: "POST",
        body: { confirmRemovals: held.map((g) => g.id) },
      });
      toast.success(result.message);
      router.refresh();
    } catch (error) {
      setActionError(explainBggError(error));
    } finally {
      await fetchData();
      setSyncing(false);
    }
  };

  const handleKeep = async () => {
    setSyncing(true);
    setActionError(null);
    try {
      const result = await apiFetch<{ message: string }>("/api/collection/import", {
        method: "POST",
        body: { keepRemovals: held.map((g) => g.id) },
      });
      toast.success(result.message);
      router.refresh();
    } catch (error) {
      setActionError(error);
    } finally {
      await fetchData();
      setSyncing(false);
    }
  };

  const handleUsernameChange = () => {
    const hasExistingCollection = syncStatus && syncStatus.stats.total > 0;
    const isChangingUsername = changesAccount(settings.bggUsername, usernameInput);

    if (hasExistingCollection && isChangingUsername) {
      setShowUsernameWarning(true);
    } else {
      saveUsername();
    }
  };

  const saveUsername = async () => {
    setSaving(true);
    setShowUsernameWarning(false);
    setActionError(null);
    try {
      const data = await apiFetch<Settings | null>("/api/settings", {
        method: "PATCH",
        body: { bggUsername: usernameInput || null },
      });
      // A proxy can answer 200 with a body that is not JSON
      if (!data) {
        setActionError("Failed to save username");
        return;
      }
      setSettings(data);
      // Show what was stored, even if the server normalised it
      loadedUsernameRef.current = data.bggUsername || "";
      setUsernameInput(loadedUsernameRef.current);
      await fetchData();
      router.refresh();
    } catch (error) {
      setActionError(error);
    } finally {
      setSaving(false);
    }
  };

  const updateSetting = async (change: Partial<Settings>) => {
    const previous = settings;
    setSettings((current) => ({ ...current, ...change }));
    try {
      await apiFetch("/api/settings", { method: "PATCH", body: change });
    } catch (error) {
      // Undo only what this request changed, and only if nothing newer did
      setSettings((current) => {
        const next = { ...current };
        for (const key of Object.keys(change) as (keyof Settings)[]) {
          if (next[key] === change[key]) Object.assign(next, { [key]: previous[key] });
        }
        return next;
      });
      toastError(error, "Failed to save setting");
    }
  };

  const handleStopQueue = async () => {
    try {
      await apiFetch("/api/scrape-status", { method: "POST" });
      await fetchQueueStatus();
    } catch (error) {
      toastError(error, "Failed to stop scraping");
    }
  };

  const handleScrapeAll = async () => {
    try {
      await apiFetch("/api/games/scrape-active", { method: "POST" });
      await fetchQueueStatus();
    } catch (error) {
      toastError(error, "Failed to start scraping");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-muted-foreground">Loading collection data...</div>
      </div>
    );
  }

  const retryLoad = () => {
    setLoading(true);
    fetchData();
  };

  // Nothing to show: without the settings the form would look unconfigured
  if (loadError && !syncStatus) {
    return <ErrorNote error={loadError} fallback="Failed to load collection data" onRetry={retryLoad} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-foreground">Collection Sync</h2>
        <p className="text-muted-foreground text-sm mt-1">
          Configure BoardGameGeek sync settings. Manage games in the{" "}
          <Link href="/" className="text-primary hover:underline">
            main collection view
          </Link>
          .
        </p>
      </div>

      {/* Collection Source & Sync */}
      <Card className="gap-0">
        <CardHeader className="border-b border-border">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">BoardGameGeek</CardTitle>
              <CardDescription>Import and sync your collection</CardDescription>
            </div>
            <Button
              onClick={handleSyncClick}
              disabled={syncing || !settings.bggUsername}
            >
              {syncing ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  <RefreshCw className="size-4" />
                  Sync Now
                </>
              )}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-6 space-y-6">
          {/* Username input */}
          <div className="flex flex-col sm:flex-row gap-3 max-w-md">
            <div className="flex-1 space-y-2">
              <Label htmlFor="bgg-username">Username</Label>
              <Input
                id="bgg-username"
                maxLength={100}
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Your BGG username"
              />
            </div>
            <Button
              variant="secondary"
              onClick={handleUsernameChange}
              disabled={saving || usernameInput === (settings.bggUsername || "")}
              className="self-end"
            >
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
          {changesAccount(settings.bggUsername, usernameInput) && (
            <p className="text-warning text-xs flex items-center gap-1">
              <AlertTriangle className="size-3" />
              Changing username will replace synced games
            </p>
          )}

          {syncing && (
            <p role="status" className="text-muted-foreground text-sm flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" />
              Syncing with BoardGameGeek… this can take a minute.
            </p>
          )}

          <ErrorNote
            error={
              actionError ||
              (!syncing &&
                syncStatus?.lastSync?.status === "failed" &&
                syncStatus.lastSync.error &&
                `Last sync failed: ${syncStatus.lastSync.error}`)
            }
            fallback="Sync failed"
          />
          <ErrorNote error={loadError} fallback="Failed to refresh" onRetry={retryLoad} />

          {held.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
              <p className="text-warning text-sm flex items-start gap-2">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                <span>
                  BoardGameGeek no longer lists {held.length} game{held.length !== 1 ? "s" : ""}.
                  Nothing was marked previously owned yet: check the list first.
                </span>
              </p>
              <details className="text-sm">
                <summary className="cursor-pointer text-foreground">
                  Show {held.length} game{held.length !== 1 ? "s" : ""}
                </summary>
                <ul className="mt-1 max-h-60 overflow-y-auto list-disc pl-5 text-muted-foreground">
                  {held.map((g) => (
                    <li key={g.id}>
                      <Link href={`/game/${g.id}`} className="hover:underline">
                        {g.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={handleConfirmRemovals} disabled={syncing}>
                  Mark as previously owned
                </Button>
                <Button size="sm" variant="ghost" onClick={handleKeep} disabled={syncing}>
                  Keep these
                </Button>
              </div>
            </div>
          )}
          {confirmDialog}

          {/* Stats */}
          {syncStatus && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-muted rounded-lg p-3">
                <div className="text-2xl font-bold text-foreground">{syncStatus.stats.total}</div>
                <div className="text-muted-foreground text-xs">Total Games</div>
              </div>
              <div className="bg-muted rounded-lg p-3">
                <div className="text-2xl font-bold text-primary">{syncStatus.stats.active}</div>
                <div className="text-muted-foreground text-xs">Visible</div>
              </div>
              <div className="bg-muted rounded-lg p-3">
                <div className="text-2xl font-bold text-success">{syncStatus.stats.scraped}</div>
                <div className="text-muted-foreground text-xs">Scraped</div>
              </div>
              <div className="bg-muted rounded-lg p-3">
                <div className="text-2xl font-bold text-foreground">
                  {syncStatus.lastSync
                    ? new Date(syncStatus.lastSync.syncedAt).toLocaleDateString()
                    : "Never"}
                </div>
                <div className="text-muted-foreground text-xs">Last Sync</div>
              </div>
            </div>
          )}

          {/* Settings Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Auto-sync schedule */}
            <div className="flex items-center justify-between gap-3 p-3 bg-muted/40 rounded-lg">
              <div>
                <Label htmlFor="sync-schedule" className="text-sm font-medium text-foreground">
                  Auto-sync
                </Label>
                <p className="text-muted-foreground text-xs mt-0.5">
                  Schedule automatic syncs
                </p>
              </div>
              <Select
                items={SCHEDULE_OPTIONS}
                value={settings.syncSchedule}
                onValueChange={(value) => value !== null && updateSetting({ syncSchedule: value })}
              >
                <SelectTrigger id="sync-schedule" className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCHEDULE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Auto-scrape new games */}
            <div className="flex items-center justify-between gap-3 p-3 bg-muted/40 rounded-lg">
              <div>
                <Label htmlFor="auto-scrape" className="text-sm font-medium">
                  Auto-scrape new games
                </Label>
                <p className="text-muted-foreground text-xs mt-0.5">
                  Fetch details on any sync
                </p>
              </div>
              <Switch
                id="auto-scrape"
                checked={settings.autoScrapeNewGames}
                onCheckedChange={(checked) => updateSetting({ autoScrapeNewGames: checked })}
              />
            </div>
          </div>

          {settings.syncSchedule !== "manual" && settings.lastScheduledSync && (
            <p className="text-muted-foreground text-xs">
              Last auto-sync: {new Date(settings.lastScheduledSync).toLocaleString()}
            </p>
          )}

          {/* Link to manage games */}
          {syncStatus && syncStatus.stats.total > 0 && (
            <div className="flex items-center gap-2 pt-2">
              <Button variant="outline" size="sm" render={<Link href="/" className="gap-2" />}>
                  <ExternalLink className="size-4" />
                  Manage Games in Collection
                </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Scrape Queue Status */}
      {queueStatus && (queueStatus.isProcessing || queueStatus.pendingCount > 0) && (
        <Card className={cn(
          "border",
          queueStatus.isStopping
            ? "bg-amber-500/10 border-amber-500/30"
            : "bg-emerald-500/10 border-emerald-500/30"
        )}>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className={cn(
                  "size-3 rounded-full animate-pulse",
                  queueStatus.isStopping ? "bg-amber-500" : "bg-emerald-500"
                )} />
                <h3 className={cn(
                  "font-medium",
                  queueStatus.isStopping ? "text-warning" : "text-success"
                )}>
                  {queueStatus.isStopping ? "Stopping..." : "Scraping in Progress"}
                </h3>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleStopQueue}
                disabled={queueStatus.isStopping}
              >
                <Square className="size-3" />
                {queueStatus.isStopping ? "Stopping..." : "Stop"}
              </Button>
            </div>

            {queueStatus.currentJob && (
              <div className="bg-card/50 rounded-lg p-3 mb-3">
                <div className="flex items-center gap-2">
                  <Loader2 className="size-4 text-success animate-spin" />
                  <span className="text-foreground text-sm font-medium">
                    {queueStatus.currentJob.gameName}
                  </span>
                  {queueStatus.isStopping && (
                    <span className="text-warning text-xs">(will stop after this)</span>
                  )}
                </div>
              </div>
            )}

            {/* Show batch-specific stats if available, otherwise global stats */}
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              {queueStatus.currentBatch ? (
                <>
                  <span className="flex items-center gap-1">
                    <CheckCircle className="size-3 text-success" />
                    {queueStatus.currentBatch.completed}/{queueStatus.currentBatch.total} completed
                  </span>
                  {queueStatus.currentBatch.pending > 0 && (
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" />
                      {queueStatus.currentBatch.pending} pending
                    </span>
                  )}
                  {queueStatus.currentBatch.failed > 0 && (
                    <span className="flex items-center gap-1">
                      <XCircle className="size-3 text-destructive" />
                      {queueStatus.currentBatch.failed} failed
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1">
                    <Clock className="size-3" />
                    {queueStatus.pendingCount} pending
                  </span>
                  <span className="flex items-center gap-1">
                    <CheckCircle className="size-3 text-success" />
                    {queueStatus.completedCount} completed
                  </span>
                  {queueStatus.failedCount > 0 && (
                    <span className="flex items-center gap-1">
                      <XCircle className="size-3 text-destructive" />
                      {queueStatus.failedCount} failed
                    </span>
                  )}
                </>
              )}
            </div>

            {/* Show failed jobs with errors */}
            {(() => {
              const failedJobs = queueStatus.recentJobs.filter(
                (job) => job.status === "failed" && job.batchId === queueStatus.currentBatch?.id
              );
              if (failedJobs.length === 0) return null;
              return (
                <div className="mt-4 pt-3 border-t border-border/50">
                  <div className="text-xs font-medium text-destructive mb-2">
                    Failed jobs:
                  </div>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {failedJobs.slice(0, 5).map((job) => (
                      <div
                        key={job.id}
                        className="text-xs bg-red-500/10 rounded px-2 py-1.5 flex items-start gap-2"
                      >
                        <XCircle className="size-3 text-destructive flex-shrink-0 mt-0.5" />
                        <div>
                          <span className="font-medium text-destructive">
                            {job.gameName}
                          </span>
                          {job.error && (
                            <span className="text-destructive ml-1">
                              — {job.error.length > 60 ? job.error.substring(0, 60) + "..." : job.error}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    {failedJobs.length > 5 && (
                      <div className="text-xs text-muted-foreground pl-5">
                        +{failedJobs.length - 5} more failed
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* Unscraped Games Notice */}
      {syncStatus && syncStatus.stats.unscrapedActive > 0 && !queueStatus?.isProcessing && (
        <Card className="bg-amber-500/10 border-amber-500/30">
          <CardContent className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-warning flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-warning text-sm font-medium">
                  {syncStatus.stats.unscrapedActive} visible game{syncStatus.stats.unscrapedActive !== 1 ? "s" : ""} not scraped
                </p>
                <p className="text-warning text-xs mt-0.5">
                  These games are missing details like images, ratings, and player counts
                </p>
              </div>
            </div>
            <Button
              onClick={handleScrapeAll}
              size="sm"
            >
              Scrape All Visible
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Manual Sync Confirmation Dialog */}
      <Dialog open={showSyncDialog} onOpenChange={setShowSyncDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              <div className="size-12 rounded-full bg-primary/20 flex items-center justify-center">
                <RefreshCw className="size-6 text-primary" />
              </div>
              Sync Collection
            </DialogTitle>
            <DialogDescription>
              Fetch latest collection from BGG
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <p className="text-muted-foreground">
              This will sync your collection from{" "}
              <span className="text-primary font-medium">{settings.bggUsername}</span> on BoardGameGeek.
            </p>
            <p className="text-muted-foreground text-sm">
              New games will be added and existing games will be updated.
            </p>

            <label className="flex items-center gap-3 p-3 bg-muted rounded-lg cursor-pointer hover:bg-muted/80 transition-colors">
              <Checkbox
                checked={syncDialogAutoScrape}
                onCheckedChange={(checked) => setSyncDialogAutoScrape(checked === true)}
              />
              <div>
                <span className="text-foreground text-sm font-medium">Auto-scrape new games</span>
                <p className="text-muted-foreground text-xs mt-0.5">
                  Automatically fetch details and images for newly added games
                </p>
              </div>
            </label>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowSyncDialog(false)}>
              Cancel
            </Button>
            <Button onClick={() => handleSync(!syncDialogAutoScrape)}>
              Start Sync
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Username Change Warning Modal */}
      <Dialog open={showUsernameWarning} onOpenChange={setShowUsernameWarning}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              <div className="size-12 rounded-full bg-amber-500/20 flex items-center justify-center">
                <AlertTriangle className="size-6 text-warning" />
              </div>
              Change BGG Username?
            </DialogTitle>
            <DialogDescription>
              This action affects your collection
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <p className="text-muted-foreground">
              You are about to change the BGG username from{" "}
              <span className="text-primary font-medium">{settings.bggUsername}</span> to{" "}
              <span className="text-primary font-medium">{usernameInput}</span>.
            </p>
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
              <p className="text-destructive text-sm">
                <strong>Warning:</strong> Synced games that are not in the new
                account&apos;s collection will be removed. Games you added by hand are kept.
              </p>
            </div>
            <p className="text-muted-foreground text-sm">
              The new collection is imported when you save. This can take a minute.
            </p>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowUsernameWarning(false)}>
              Cancel
            </Button>
            <Button onClick={saveUsername}>
              Yes, Change Username
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
