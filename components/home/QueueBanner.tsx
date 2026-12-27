"use client";

import { useSyncExternalStore } from "react";
import { CheckCircle, Clock, Square, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isQueueBusy, type QueueStore } from "./scrape-queue";

/**
 * Progress of the scrape worker. The only thing that reads the whole status, so
 * a poll re-renders this and not the page.
 */
export function QueueBanner({ queue, onStop }: { queue: QueueStore; onStop: () => void }) {
  const queueStatus = useSyncExternalStore(queue.subscribe, queue.get, () => null);
  if (!queueStatus || !isQueueBusy(queueStatus)) return null;

  return (
    <div className={cn(
      "border-b px-4 sm:px-6 py-3",
      queueStatus.isStopping
        ? "bg-amber-500/10 border-amber-500/30"
        : "bg-emerald-500/10 border-emerald-500/30"
    )}>
      <div className="max-w-7xl mx-auto lg:mx-0 lg:max-w-none flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={cn(
            "size-2.5 rounded-full animate-pulse",
            queueStatus.isStopping ? "bg-amber-500" : "bg-emerald-500"
          )} />
          <span className={cn(
            "text-sm font-medium",
            queueStatus.isStopping ? "text-warning" : "text-success"
          )}>
            {queueStatus.isStopping ? "Stopping..." : "Fetching details"}
            {queueStatus.currentJob && (
              <span className="text-muted-foreground ml-2">
                {queueStatus.currentJob.gameName}
              </span>
            )}
          </span>
          {/* Show batch-specific stats if available, otherwise global stats */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {queueStatus.currentBatch ? (
              <>
                <span className="flex items-center gap-1">
                  <CheckCircle className="size-3 text-success" />
                  {queueStatus.currentBatch.completed}/{queueStatus.currentBatch.total}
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
                  {queueStatus.completedCount}
                </span>
                {queueStatus.failedCount > 0 && (
                  <span className="flex items-center gap-1">
                    <XCircle className="size-3 text-destructive" />
                    {queueStatus.failedCount}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onStop}
          disabled={queueStatus.isStopping}
        >
          <Square className="size-3" />
          Stop
        </Button>
      </div>
    </div>
  );
}
