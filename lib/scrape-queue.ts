/**
 * Database-backed scrape queue with background worker
 *
 * Jobs are stored in SQLite and processed in batches of up to 20 games, one BGG
 * request per batch. Each game keeps its own job, status and retry count.
 * Survives server restarts and provides full job history.
 */

import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { scrapeGames } from "./sync";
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
  // The jobs claimed for the request in progress
  currentJobIds: string[];
  currentBatchId: string | null;
  stopRequested: boolean;
  // Something was queued while the worker was running: look again when it ends
  wake: boolean;
  // Running jobs asked for again after Cancel: they must not be dropped
  requeuedJobIds: Set<string>;
  // Jobs the database would not let us finish or release yet
  stuckJobIds: string[];
  // Jobs that were running when Cancel was pressed
  cancelledJobIds: Set<string>;
  // Times in a row BGG told us to slow down
  limitedCount: number;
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
  currentJobIds: [],
  currentBatchId: null,
  stopRequested: false,
  wake: false,
  requeuedJobIds: new Set(),
  stuckJobIds: [],
  cancelledJobIds: new Set(),
  limitedCount: 0,
  shuttingDown: false,
  cancelling: null,
  endPause: null,
});

function pause(ms: number, { evenIfStopping = false } = {}): Promise<void> {
  if (state.stopRequested && !evenIfStopping) return Promise.resolve();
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

// What one BGG request can carry
const BATCH_SIZE = 20;

// Error prefix of jobs whose shared request failed: each is then tried alone,
// so one bad game cannot take the others down with it
const ALONE = "Batch request failed: ";

// Pause when BGG says to slow down: doubles each time in a row, and a longer
// Retry-After wins
const RATE_LIMIT_DELAY_MS = 60 * 1000;
const RATE_LIMIT_MAX_MS = 60 * 60 * 1000;
const RATE_LIMIT_CEILING_MS = 24 * 60 * 60 * 1000;

// Delay between retries (exponential backoff base)
const RETRY_DELAY_BASE_MS = 2000;

// Pause after the database failed under the worker, before it tries again
const DB_ERROR_DELAY_MS = 2000;

// Longest a retry waits because BGG asked us to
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
export async function enqueueScrape(gameId: string, gameName: string): Promise<ScrapeJob> {
  const job = await createJob(gameId, gameName);
  startWorker();
  return job;
}

async function createJob(gameId: string, gameName: string, batchId?: string): Promise<ScrapeJob> {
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
        state.requeuedJobIds.add(existing.id);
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

  // Start the worker once everything is queued, so it can fill its requests
  try {
    for (const game of games) {
      jobs.push(await createJob(game.id, game.name, batchId));
    }
  } finally {
    startWorker();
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
    state.currentJobIds.length > 0
      ? prisma.scrapeJob.findUnique({ where: { id: state.currentJobIds[0] } })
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

/** Anything running or waiting to run */
export async function isQueueBusy(): Promise<boolean> {
  if (state.worker) return true;
  const open = await prisma.scrapeJob.count({
    where: { status: { in: ["pending", "processing"] } },
  });
  return open > 0;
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
    state.requeuedJobIds.clear();
    for (const id of [...state.currentJobIds, ...state.stuckJobIds]) {
      state.cancelledJobIds.add(id);
    }
    state.endPause?.();
    console.log("[ScrapeQueue] Stop requested - will stop after the current request");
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

/** Put jobs we were working on back in the queue */
async function releaseJobs(jobIds: string[]): Promise<void> {
  await prisma.scrapeJob.updateMany({
    where: { id: { in: jobIds }, status: "processing" },
    data: { status: "pending", startedAt: null },
  });
}

/**
 * Stop the worker for a server shutdown. The current request gets a moment to
 * finish, otherwise its jobs go back to the queue for the next start.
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

  if (state.currentJobIds.length > 0) {
    await releaseJobs(state.currentJobIds);
    console.log("[ScrapeQueue] Interrupted jobs returned to the queue");
  }
}

/**
 * Handle a failed job - either retry or mark as permanently failed. Returns how
 * long the queue should pause. An uncharged failure does not use up a retry.
 */
async function handleJobFailure(
  job: ScrapeJob,
  errorMessage: string,
  error?: unknown,
  { charge = true, alone = false } = {}
): Promise<number> {
  // Most likely cut off by the shutdown itself: does not count as an attempt
  if (state.shuttingDown) {
    await releaseJobs([job.id]);
    return 0;
  }

  const { id: jobId, gameName, retryCount, maxRetries } = job;
  const bggError = error instanceof BggError ? error : null;
  const retryAfter = Math.min(bggError?.retryAfterMs ?? 0, RETRY_AFTER_MAX_MS);

  // A rejected token will not fix itself by retrying
  const canRetry = bggError?.code !== "BGG_AUTH" && (!charge || retryCount < maxRetries);
  const attemptError = charge
    ? `Attempt ${retryCount + 1} failed: ${errorMessage}`
    : `${alone ? ALONE : ""}${errorMessage}`;

  // In a transaction, like createJob: a request for this game lands either
  // before this decision or after the job has left "processing"
  const retryDelay = await prisma.$transaction(async (tx) => {
    const write = (data: Prisma.ScrapeJobUpdateInput) =>
      tx.scrapeJob.update({ where: { id: jobId }, data });

    if (state.requeuedJobIds.has(jobId)) {
      // Asked for again after Cancel: that request starts from scratch
      await write({ status: "pending", retryCount: 0, error: attemptError, startedAt: null });
    } else if (canRetry && state.stopRequested) {
      await write({ status: "cancelled", error: attemptError, completedAt: new Date() });
    } else if (canRetry) {
      // Back to pending, one attempt down if this one counts
      await write({
        status: "pending",
        retryCount: retryCount + (charge ? 1 : 0),
        error: attemptError,
        startedAt: null,
      });
      if (!charge) return RETRY_DELAY_BASE_MS;
      return Math.max(RETRY_DELAY_BASE_MS * Math.pow(2, retryCount), retryAfter); // 2s, 4s, 8s...
    } else {
      // Max retries exceeded - mark as permanently failed
      await write({
        status: "failed",
        error: `Failed after ${retryCount + 1} attempt(s): ${errorMessage}`,
        completedAt: new Date(),
      });
      console.log(
        `[ScrapeQueue] Permanently failed: ${gameName} (after ${retryCount + 1} attempts)`
      );
    }
    return 0;
  });

  if (retryDelay) {
    console.log(`[ScrapeQueue] Will retry ${gameName} after ${retryDelay}ms`);
  }
  return retryDelay;
}

/**
 * Claim the next jobs: the oldest pending one and, unless it failed before,
 * up to 19 more that have not either. `claimed` is filled as we go, so the
 * caller can release them if this throws.
 */
async function claimJobs(claimed: string[]): Promise<ScrapeJob[] | null> {
  const pending = (await prisma.scrapeJob.findMany({
    where: { status: "pending" },
    orderBy: { createdAt: "asc" },
    take: BATCH_SIZE,
  })) as ScrapeJob[];
  if (pending.length === 0) return null;

  const fresh = (job: ScrapeJob) => job.retryCount === 0 && !job.error?.startsWith(ALONE);
  // Failed ones wait until they reach the front, then go alone
  const wanted = fresh(pending[0]) ? pending.filter(fresh) : [pending[0]];

  state.requeuedJobIds.clear();
  state.cancelledJobIds.clear();
  const jobs: ScrapeJob[] = [];
  for (const job of wanted) {
    if (state.stopRequested) break;
    // Claim it: only one worker can move a job out of "pending"
    claimed.push(job.id); // first: a claim can fail after it was written
    const claim = await prisma.scrapeJob.updateMany({
      where: { id: job.id, status: "pending" },
      data: { status: "processing", startedAt: new Date() },
    });
    if (claim.count === 0) claimed.pop();
    else jobs.push(job);
  }
  return jobs;
}

function rateLimitDelay({ retryAfterMs = 0 }: BggError): number {
  const backoff = Math.min(RATE_LIMIT_DELAY_MS * 2 ** state.limitedCount++, RATE_LIMIT_MAX_MS);
  const delay = Math.max(backoff, Math.min(retryAfterMs, RATE_LIMIT_CEILING_MS));
  console.log(`[ScrapeQueue] BGG asks us to slow down: waiting ${Math.round(delay / 1000)}s`);
  return delay;
}

/** Fetch the claimed games and record how each job went */
async function runJobs(jobs: ScrapeJob[]): Promise<number> {
  console.log(`[ScrapeQueue] Processing: ${jobs.map((j) => j.gameName).join(", ")}`);

  let delay = 0;
  let failed: Map<string, string>;
  try {
    failed = await scrapeGames(jobs.map((j) => j.gameId));
  } catch (error) {
    // The request failed as a whole, so it says little about any one game
    const message = error instanceof Error ? error.message : String(error);
    console.error("[ScrapeQueue] BGG request failed:", error);
    const code = error instanceof BggError ? error.code : null;
    // Told to wait: no game is to blame. Otherwise one of several might be.
    const limited = code === "BGG_RATE_LIMITED" || code === "BGG_QUEUED";
    const alone = !limited && code !== "BGG_AUTH" && jobs.length > 1;
    for (const job of jobs) {
      const options = { charge: !limited && !alone, alone };
      delay = Math.max(delay, await handleJobFailure(job, message, error, options));
    }
    return limited ? rateLimitDelay(error as BggError) : delay;
  }
  state.limitedCount = 0;

  for (const job of jobs) {
    const reason = failed.get(job.gameId);
    if (reason === undefined) {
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
      delay = Math.max(delay, await handleJobFailure(job, reason));
    }
  }
  return delay;
}

/**
 * Release the jobs a database error left in "processing", if any. It was not the
 * jobs' doing, so no retry is charged. Those the user cancelled stay cancelled,
 * unless asked for again (or the server is only shutting down).
 */
async function releaseStuckJobs(): Promise<void> {
  if (state.stuckJobIds.length === 0) return;
  const cancelled = state.stuckJobIds.filter(
    (id) => state.cancelledJobIds.has(id) && !state.requeuedJobIds.has(id)
  );
  if (cancelled.length > 0 && !state.shuttingDown) {
    await prisma.scrapeJob.updateMany({
      where: { id: { in: cancelled }, status: "processing" },
      data: { status: "cancelled", completedAt: new Date() },
    });
  }
  await releaseJobs(state.stuckJobIds);
  state.stuckJobIds = [];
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
      state.currentJobIds = [];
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
  // After Cancel, stays until the database lets go of any stuck job
  while (!state.stopRequested || (state.stuckJobIds.length > 0 && !state.shuttingDown)) {
    const claimed: string[] = [];
    try {
      await state.cancelling;
      await releaseStuckJobs();
      if (state.stopRequested) return;

      state.currentJobIds = claimed;
      const jobs = await claimJobs(claimed);
      if (!jobs) return; // No more jobs
      if (jobs.length === 0) continue; // Taken by someone else, or Cancel
      state.currentBatchId = jobs[0].batchId ?? null;

      const retryDelay = await runJobs(jobs);
      state.currentJobIds = [];

      // Before retrying, and a little between requests to be nice to BGG
      if (retryDelay) await pause(retryDelay);
      await pause(500);
    } catch (error) {
      console.error("[ScrapeQueue] Queue error:", error);
      // Don't leave jobs stuck in "processing"; retried until it works
      if (state.stuckJobIds.length === 0) state.stuckJobIds = claimed;
      await pause(DB_ERROR_DELAY_MS, { evenIfStopping: !state.shuttingDown });
      await releaseStuckJobs().catch(() => {});
      state.currentJobIds = [];
    }
  }
}
