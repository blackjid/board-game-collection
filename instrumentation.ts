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

    // Answers that were being written when the last run ended without stopping them
    try {
      const { interruptLeftovers } = await import("@/lib/chat-jobs");
      await interruptLeftovers();
    } catch (error) {
      console.error("[Ask] Error closing unfinished answers:", error);
    }

    // For local servers: no game refresh, no resumed scrape jobs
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
    const { resumeInterruptedJobs, cleanupOldJobs } = await import("@/lib/scrape-queue");

    // Resume any interrupted scrape jobs from previous server run
    try {
      await resumeInterruptedJobs();
    } catch (error) {
      console.error("[ScrapeQueue] Error resuming jobs:", error);
    }

    // Refresh the details of the games scraped longest ago, a few an hour
    const { refreshStaleGames } = await import("@/lib/bgg-refresh");
    setInterval(async () => {
      try {
        await refreshStaleGames();
      } catch (error) {
        console.error("[Scheduler] Error refreshing games:", error);
      }
    }, 60 * 60 * 1000);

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
