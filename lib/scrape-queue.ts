/**
 * Database-backed scrape queue with background worker
 *
 * Jobs are stored in SQLite and processed sequentially.
 * Survives server restarts and provides full job history.
 */

import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { scrapeGame } from "./sync";
import { BggError } from "./bgg/errors";

// Job status types
export type JobStatus = "pending" | "processing" | "completed" | "failed" | "cancelled";

export interface ScrapeJob {
  id: string;
  gameId: string;
  gameName: string;
  status: JobStatus;
  error?: string | null;
  createdAt: Date;
  startedAt?: Date | null;
  completedAt?: Date | null;
  retryCount: number;
  maxRetries: number;
  batchId?: string | null;
}

export interface BatchStats {
  id: string;
  total: number;
  completed: number;
  failed: number;
  pending: number;
  processing: number;
}

export interface QueueStatus {
  isProcessing: boolean;
  isStopping: boolean;
  currentJob: ScrapeJob | null;
  pendingCount: number;
  completedCount: number;
  failedCount: number;
  cancelledCount: number;
  recentJobs: ScrapeJob[];
  // Batch-specific stats for active batch
  currentBatch: BatchStats | null;
}

// Worker state (in-memory, but jobs are in DB)
interface WorkerState {
  worker: Promise<void> | null;
  currentJobId: string | null;
  currentBatchId: string | null;
  stopRequested: boolean;
  // Something was queued while the worker was running: look again when it ends
  wake: boolean;
  // The running job, asked for again after Cancel: it must not be dropped
  requeuedJobId: string | null;
  // A job the database would not let us finish or release yet
  stuckJobId: string | null;
  shuttingDown: boolean;
  // Cancel's write while it is in flight: nothing is claimed until it lands
  cancelling: Promise<unknown> | null;
  // Ends the worker's current pause early
  endPause: (() => void) | null;
}

// One per process: server.ts and each Next.js bundle load their own copy of this
// module, and they must all see (and stop) the same worker.
const globalForQueue = globalThis as unknown as { scrapeQueue?: WorkerState };
const state = (globalForQueue.scrapeQueue ??= {
  worker: null,
  currentJobId: null,
  currentBatchId: null,
  stopRequested: false,
  wake: false,
  requeuedJobId: null,
  stuckJobId: null,
  shuttingDown: false,
  cancelling: null,
  endPause: null,
});

function pause(ms: number): Promise<void> {
  if (state.stopRequested) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    state.endPause = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}

// How many days to keep completed jobs
const JOB_RETENTION_DAYS = 7;

// Default max retries for failed jobs
const DEFAULT_MAX_RETRIES = 3;

// Delay between retries (exponential backoff base)
const RETRY_DELAY_BASE_MS = 2000;

// Pause after the database failed under the worker, before it tries again
const DB_ERROR_DELAY_MS = 2000;

// Longest we pause the queue because BGG asked us to
const RETRY_AFTER_MAX_MS = 5 * 60 * 1000;

/**
 * Generate a unique batch ID
 */
function generateBatchId(): string {
  return `batch_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

/**
 * Add a game to the scrape queue
 * @param gameId - The BGG game ID
 * @param gameName - The game name for display
 * @param batchId - Optional batch ID to group jobs together
 */
export async function enqueueScrape(
  gameId: string,
  gameName: string,
  batchId?: string
): Promise<ScrapeJob> {
  // One transaction, so two requests for the same game cannot both create a job
  const job = await prisma.$transaction(async (tx) => {
    // Check if already in queue (pending or processing)
    const existing = await tx.scrapeJob.findFirst({
      where: {
        gameId,
        status: { in: ["pending", "processing"] },
      },
    });

    if (existing) {
      // Decided in here so a failure being written right now sees it
      if (existing.status === "processing" && state.stopRequested) {
        state.requeuedJobId = existing.id;
      }
      return existing;
    }

    return tx.scrapeJob.create({
      data: {
        gameId,
        gameName,
        status: "pending",
        // Use provided batch ID, current active batch, or generate new one
        batchId: batchId ?? state.currentBatchId ?? generateBatchId(),
        maxRetries: DEFAULT_MAX_RETRIES,
      },
    });
  });

  startWorker();

  return job as ScrapeJob;
}

/**
 * Add multiple games to the scrape queue
 * All jobs in a batch share the same batchId for tracking
 */
export async function enqueueScrapeMany(games: Array<{ id: string; name: string }>): Promise<ScrapeJob[]> {
  // Generate a new batch ID for this group of jobs
  const batchId = generateBatchId();
  state.currentBatchId = batchId;

  const jobs: ScrapeJob[] = [];

  for (const game of games) {
    const job = await enqueueScrape(game.id, game.name, batchId);
    jobs.push(job);
  }

  return jobs;
}

/**
 * Get a specific job by ID
 */
export async function getJob(jobId: string): Promise<ScrapeJob | null> {
  const job = await prisma.scrapeJob.findUnique({
    where: { id: jobId },
  });
  return job as ScrapeJob | null;
}

/**
 * Get current queue status with batch-aware statistics
 */
export async function getQueueStatus(): Promise<QueueStatus> {
  // Find the active batch (has pending or processing jobs)
  const activeBatchJob = await prisma.scrapeJob.findFirst({
    where: { status: { in: ["pending", "processing"] } },
    select: { batchId: true },
    orderBy: { createdAt: "desc" },
  });

  const activeBatchId = activeBatchJob?.batchId ?? state.currentBatchId;

  // Get batch-specific stats if we have an active batch
  let currentBatch: BatchStats | null = null;
  if (activeBatchId) {
    const batchJobs = await prisma.scrapeJob.groupBy({
      by: ["status"],
      where: { batchId: activeBatchId },
      _count: true,
    });

    const statusCounts: Record<string, number> = {};
    let total = 0;
    for (const group of batchJobs) {
      statusCounts[group.status] = group._count;
      total += group._count;
    }

    currentBatch = {
      id: activeBatchId,
      total,
      completed: statusCounts["completed"] ?? 0,
      failed: statusCounts["failed"] ?? 0,
      pending: statusCounts["pending"] ?? 0,
      processing: statusCounts["processing"] ?? 0,
    };
  }

  // Get global counts and recent jobs
  const [pendingCount, completedCount, failedCount, cancelledCount, recentJobs, currentJob] = await Promise.all([
    prisma.scrapeJob.count({ where: { status: "pending" } }),
    prisma.scrapeJob.count({ where: { status: "completed" } }),
    prisma.scrapeJob.count({ where: { status: "failed" } }),
    prisma.scrapeJob.count({ where: { status: "cancelled" } }),
    prisma.scrapeJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    state.currentJobId
      ? prisma.scrapeJob.findUnique({ where: { id: state.currentJobId } })
      : null,
  ]);

  return {
    isProcessing: !!state.worker,
    isStopping: state.stopRequested,
    currentJob: currentJob as ScrapeJob | null,
    pendingCount,
    completedCount,
    failedCount,
    cancelledCount,
    recentJobs: recentJobs as ScrapeJob[],
    currentBatch,
  };
}

/**
 * Clear completed/failed jobs older than retention period
 */
export async function cleanupOldJobs(): Promise<number> {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - JOB_RETENTION_DAYS);

  const result = await prisma.scrapeJob.deleteMany({
    where: {
      status: { in: ["completed", "failed", "cancelled"] },
      completedAt: { lt: cutoffDate },
    },
  });

  if (result.count > 0) {
    console.log(`[ScrapeQueue] Cleaned up ${result.count} old jobs`);
  }

  return result.count;
}

/**
 * Cancel all pending jobs and stop the worker after current job
 * Returns the number of jobs cancelled
 */
export async function cancelQueue(): Promise<{ cancelled: number; stopping: boolean }> {
  // Stop first, so a job failing right now is not put back in the queue
  const stopping = !!state.worker;
  if (stopping) {
    state.stopRequested = true;
    state.requeuedJobId = null;
    state.endPause?.();
    console.log("[ScrapeQueue] Stop requested - will stop after current job");
  }

  const update = prisma.scrapeJob.updateMany({
    where: { status: "pending" },
    data: {
      status: "cancelled",
      completedAt: new Date(),
    },
  });
  state.cancelling = Promise.resolve(update).catch(() => {}); // the caller gets the error
  let result;
  try {
    result = await update;
  } catch (error) {
    startWorker(); // nothing was cancelled: don't leave it waiting
    throw error;
  }

  console.log(`[ScrapeQueue] Cancelled ${result.count} pending jobs`);

  return { cancelled: result.count, stopping };
}

/**
 * Cancel a specific job by ID
 * Only works for pending jobs
 */
export async function cancelJob(jobId: string): Promise<boolean> {
  const job = await prisma.scrapeJob.findUnique({
    where: { id: jobId },
  });

  if (!job || job.status !== "pending") {
    return false;
  }

  // The worker may have claimed it since
  const { count } = await prisma.scrapeJob.updateMany({
    where: { id: jobId, status: "pending" },
    data: {
      status: "cancelled",
      completedAt: new Date(),
    },
  });
  if (count === 0) return false;

  console.log(`[ScrapeQueue] Cancelled job: ${job.gameName}`);
  return true;
}

/**
 * Resume any jobs that were interrupted (e.g., server restart)
 * Called on server startup. Assumes one server process per database.
 */
export async function resumeInterruptedJobs(): Promise<void> {
  // With no live worker, a "processing" job was cut off: put it back
  if (!state.worker) {
    const interrupted = await prisma.scrapeJob.updateMany({
      where: { status: "processing" },
      data: { status: "pending", startedAt: null },
    });

    if (interrupted.count > 0) {
      console.log(`[ScrapeQueue] Reset ${interrupted.count} interrupted jobs to pending`);
    }
  }

  // Check if there are pending jobs and start processing
  const pendingCount = await prisma.scrapeJob.count({
    where: { status: "pending" },
  });

  if (pendingCount > 0) {
    console.log(`[ScrapeQueue] Resuming ${pendingCount} pending jobs...`);
    startWorker();
  }

  // Cleanup old jobs
  await cleanupOldJobs();
}

/** Put a job we were working on back in the queue */
async function releaseJob(jobId: string, retry: boolean): Promise<void> {
  await prisma.scrapeJob.updateMany({
    where: { id: jobId, status: "processing" },
    data: {
      status: "pending",
      startedAt: null,
      ...(retry && { retryCount: { increment: 1 } }),
    },
  });
}

/**
 * Stop the worker for a server shutdown. The current job gets a moment to
 * finish, otherwise it goes back to the queue for the next start.
 */
export async function stopQueue(graceMs = 5000): Promise<void> {
  state.shuttingDown = true;
  state.stopRequested = true;
  state.endPause?.();
  if (!state.worker) return;

  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    state.worker,
    new Promise((resolve) => (timer = setTimeout(resolve, graceMs))),
  ]);
  clearTimeout(timer);

  if (state.currentJobId) {
    await releaseJob(state.currentJobId, false);
    console.log("[ScrapeQueue] Interrupted job returned to the queue");
  }
}

/**
 * Handle a failed job - either retry or mark as permanently failed
 */
async function handleJobFailure(
  jobId: string,
  gameName: string,
  errorMessage: string,
  currentRetryCount: number,
  maxRetries: number,
  error?: unknown
): Promise<void> {
  // Most likely cut off by the shutdown itself: does not count as an attempt
  if (state.shuttingDown) {
    await releaseJob(jobId, false);
    return;
  }

  const bggError = error instanceof BggError ? error : null;

  // A rejected token will not fix itself by retrying
  const canRetry = bggError?.code !== "BGG_AUTH" && currentRetryCount < maxRetries;
  const attemptError = `Attempt ${currentRetryCount + 1} failed: ${errorMessage}`;

  // In a transaction, like enqueueScrape: a request for this game lands either
  // before this decision or after the job has left "processing"
  const retryDelay = await prisma.$transaction(async (tx) => {
    const write = (data: Prisma.ScrapeJobUpdateInput) =>
      tx.scrapeJob.update({ where: { id: jobId }, data });

    if (state.requeuedJobId === jobId) {
      // Asked for again after Cancel: that request starts from scratch
      await write({ status: "pending", retryCount: 0, error: attemptError, startedAt: null });
    } else if (canRetry && state.stopRequested) {
      await write({ status: "cancelled", error: attemptError, completedAt: new Date() });
    } else if (canRetry) {
      // Schedule for retry - increment retry count and reset to pending
      await write({
        status: "pending",
        retryCount: currentRetryCount + 1,
        error: attemptError,
        startedAt: null,
      });
      return Math.max(
        RETRY_DELAY_BASE_MS * Math.pow(2, currentRetryCount), // 2s, 4s, 8s...
        Math.min(bggError?.retryAfterMs ?? 0, RETRY_AFTER_MAX_MS)
      );
    } else {
      // Max retries exceeded - mark as permanently failed
      await write({
        status: "failed",
        error: `Failed after ${currentRetryCount + 1} attempt(s): ${errorMessage}`,
        completedAt: new Date(),
      });
      console.log(
        `[ScrapeQueue] Permanently failed: ${gameName} (after ${currentRetryCount + 1} attempts)`
      );
    }
    return 0;
  });

  if (retryDelay) {
    console.log(
      `[ScrapeQueue] Will retry ${gameName} (attempt ${currentRetryCount + 2}/${maxRetries + 1}) after ${retryDelay}ms`
    );

    // Add delay before retry
    await pause(retryDelay);
  }
}

/** Release the job a database error left in "processing", if any */
async function releaseStuckJob(): Promise<void> {
  if (!state.stuckJobId) return;
  await releaseJob(state.stuckJobId, true);
  state.stuckJobId = null;
}

/**
 * Start the background worker, unless one is already running
 */
function startWorker(): void {
  if (state.shuttingDown) return;
  if (state.worker) {
    state.wake = true;
    return;
  }

  state.stopRequested = false;
  state.wake = false;
  state.worker = processQueue()
    .catch((error) => console.error("[ScrapeQueue] Worker crashed:", error))
    .finally(() => {
      state.worker = null;
      state.currentJobId = null;
      state.currentBatchId = null;
      state.stopRequested = false;
      console.log("[ScrapeQueue] Worker idle.");
      if (state.wake) startWorker();
    });
}

/**
 * Process the queue (runs in background)
 */
async function processQueue(): Promise<void> {
  while (!state.stopRequested) {
    let jobId: string | null = null;
    try {
      await state.cancelling;
      await releaseStuckJob();

      // Get next pending job
      const job = await prisma.scrapeJob.findFirst({
        where: { status: "pending" },
        orderBy: { createdAt: "asc" },
      });

      if (!job) return; // No more jobs
      if (state.stopRequested) return;

      // Claim it: only one worker can move a job out of "pending"
      jobId = job.id; // set first: a claim can fail after it was written
      const claim = await prisma.scrapeJob.updateMany({
        where: { id: job.id, status: "pending" },
        data: {
          status: "processing",
          startedAt: new Date(),
        },
      });
      if (claim.count === 0) continue;

      state.requeuedJobId = null;
      state.currentJobId = job.id;
      state.currentBatchId = job.batchId;

      const retryInfo = job.retryCount > 0 ? ` (retry ${job.retryCount}/${job.maxRetries})` : "";
      console.log(`[ScrapeQueue] Processing: ${job.gameName} (${job.gameId})${retryInfo}`);

      try {
        const success = await scrapeGame(job.gameId);

        if (success) {
          await prisma.scrapeJob.update({
            where: { id: job.id },
            data: {
              status: "completed",
              completedAt: new Date(),
              error: null, // Clear any previous error
            },
          });
          console.log(`[ScrapeQueue] Completed: ${job.gameName}`);
        } else {
          // Scrape returned false - handle as failure with possible retry
          await handleJobFailure(
            job.id,
            job.gameName,
            "Scrape returned false",
            job.retryCount,
            job.maxRetries
          );
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error(`[ScrapeQueue] Error scraping ${job.gameName}:`, error);

        // Handle failure with possible retry
        await handleJobFailure(
          job.id,
          job.gameName,
          errorMessage,
          job.retryCount,
          job.maxRetries,
          error
        );
      }

      state.currentJobId = null;

      // Small delay between jobs to be nice to BGG
      await pause(500);
    } catch (error) {
      console.error("[ScrapeQueue] Queue error:", error);
      // Don't leave the job stuck in "processing"; retried until it works
      state.stuckJobId ??= jobId;
      await pause(DB_ERROR_DELAY_MS);
      await releaseStuckJob().catch(() => {});
      state.currentJobId = null;
    }
  }
}
