export async function register() {
  // Only run on the server
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // A backup copy holds password hashes: don't leave one behind after a crash
    try {
      const { removeStaleCopies } = await import("@/lib/backup");
      await removeStaleCopies();
    } catch (error) {
      console.error("[Backup] Error removing old copies:", error);
    }

    // For local servers: no scheduled syncs, no resumed scrape jobs
    // (starting a scrape by hand still works through all pending jobs)
    const disable = (process.env.DISABLE_SCHEDULER ?? "").trim().toLowerCase();
    if (["1", "true", "yes", "on"].includes(disable)) {
      console.log("[Scheduler] Disabled by DISABLE_SCHEDULER.");
      return;
    }
    if (!["", "0", "false", "no", "off"].includes(disable)) {
      console.warn(`[Scheduler] Unknown DISABLE_SCHEDULER value "${disable}": not disabled.`);
    }

    console.log("[Scheduler] Initializing background services...");

    // Import functions dynamically to avoid bundling issues
    const { isSyncDue, runScheduledSync } = await import("@/lib/sync");
    const { resumeInterruptedJobs, cleanupOldJobs } = await import("@/lib/scrape-queue");

    // Resume any interrupted scrape jobs from previous server run
    try {
      await resumeInterruptedJobs();
    } catch (error) {
      console.error("[ScrapeQueue] Error resuming jobs:", error);
    }

    // Check interval: every minute
    const CHECK_INTERVAL_MS = 60 * 1000;

    const { refreshStaleGames } = await import("@/lib/bgg-refresh");
    const REFRESH_INTERVAL_MS = 60 * 60 * 1000;
    let lastRefresh = Date.now(); // the first one an hour after start

    // Flag to prevent concurrent syncs
    let isSyncing = false;

    const checkAndSync = async () => {
      if (isSyncing) {
        console.log("[Scheduler] Still busy, skipping...");
        return;
      }

      try {
        // Set before the first await so two checks cannot both start a sync
        isSyncing = true;
        if (await isSyncDue()) {
          console.log("[Scheduler] Sync is due, starting...");
          await runScheduledSync();
          console.log("[Scheduler] Sync finished.");
        }
        // In here so a scheduled sync cannot start while it runs
        if (Date.now() - lastRefresh >= REFRESH_INTERVAL_MS) {
          lastRefresh = Date.now();
          await refreshStaleGames();
        }
      } catch (error) {
        console.error("[Scheduler] Error during sync check:", error);
      } finally {
        isSyncing = false;
      }
    };

    // Run check every minute
    setInterval(checkAndSync, CHECK_INTERVAL_MS);

    // Also run an initial check after a short delay (let server fully start)
    setTimeout(checkAndSync, 10000);

    const { pruneOldRecords } = await import("@/lib/maintenance");
    // Hourly cleanup also runs when nobody signs in or creates a pick.
    setInterval(async () => {
      try {
        await cleanupOldJobs();
        await pruneOldRecords();
      } catch (error) {
        console.error("[Scheduler] Error cleaning up old records:", error);
      }
    }, 60 * 60 * 1000);

    console.log("[Scheduler] Background services started.");
  }
}
