// @vitest-environment node
// Claiming, cancel/enqueue races and recovery against a real SQLite database.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from "vitest";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { BggError } from "@/lib/bgg/errors";

vi.unmock("@/lib/prisma");

// scrapeGame answers for one game; scrapeGames is the batch call the queue makes
const { scrapeGame, scrapeGames } = vi.hoisted(() => {
  const scrapeGame = vi.fn<(gameId: string) => Promise<boolean>>();
  const scrapeGames = vi.fn(async (ids: string[]) => {
    const failed = new Map<string, string>();
    for (const id of ids) if (!(await scrapeGame(id))) failed.set(id, "no data");
    return failed;
  });
  return { scrapeGame, scrapeGames };
});
vi.mock("./scrape", () => ({ scrapeGames }));

const MIGRATIONS = path.resolve(process.cwd(), "prisma/migrations");
type Queue = typeof import("./scrape-queue");
const globals = globalThis as unknown as { scrapeQueue?: unknown };

// A second copy of the module, as another Next.js bundle would load it
async function loadQueue(): Promise<Queue> {
  vi.resetModules();
  return import("./scrape-queue");
}

/** A scrape that stays in flight until the test settles it */
function deferred() {
  let resolve!: (ok: boolean) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<boolean>((res, rej) => ([resolve, reject] = [res, rej]));
  return { promise, resolve, reject };
}

describe("scrape queue against a real database", () => {
  let dir: string;
  let file: string;
  let prisma: typeof import("./prisma").default;
  let queue: Queue;

  const statuses = async () =>
    (await prisma.scrapeJob.findMany({ orderBy: { gameId: "asc" } })).map((j) => j.status);
  const until = (check: () => unknown) => vi.waitFor(check, { timeout: 4000, interval: 20 });
  /** Skip the queue's retry and database-error pauses. Call before they start */
  const fakePauses = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // waitFor drives fake timers itself; this moves them a whole pause per check
  const afterPauses = (check: () => unknown) =>
    until(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await check();
    });
  const idle = () => until(async () => expect((await queue.getQueueStatus()).isProcessing).toBe(false));
  const addJob = (gameId: string, status = "pending") =>
    prisma.scrapeJob.create({ data: { gameId, gameName: gameId, status } });

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "queue-db-"));
    file = path.join(dir, "test.db");
    const url = `file:${file}`;

    const db = await new PrismaLibSql({ url }).connect();
    for (const name of readdirSync(MIGRATIONS).filter((m) => !m.endsWith(".toml")).sort()) {
      await db.executeScript(readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
    await db.dispose();

    vi.stubEnv("DATABASE_URL", url);
    prisma = (await import("./prisma")).default;
  });

  beforeEach(async () => {
    scrapeGame.mockReset().mockResolvedValue(true);
    scrapeGames.mockClear();
    delete globals.scrapeQueue;
    await prisma.scrapeJob.deleteMany();
    await prisma.game.deleteMany();
    const gameIds = Array.from({ length: 45 }, (_, i) => String(i + 1));
    await prisma.game.createMany({
      data: [...new Set(gameIds.flatMap((id) => [id, id.padStart(2, "0")]))].map((id) => ({ id, name: id })),
    });
    queue = await loadQueue();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await queue.cancelQueue();
    await idle();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("drops the job of a game deleted while it was fetched", async () => {
    scrapeGame.mockImplementation(async (id) => {
      await prisma.game.delete({ where: { id } });
      return false;
    });
    await queue.enqueueScrape("1", "A");
    await until(async () => expect(await statuses()).toEqual([]));
    expect(scrapeGame).toHaveBeenCalledTimes(1);
  });

  it("never lets two workers take the same job", async () => {
    for (const id of ["1", "2", "3", "4"]) await addJob(id);
    const first = queue;
    delete globals.scrapeQueue; // as if a second process
    const second = await loadQueue();

    await Promise.all([first.resumeInterruptedJobs(), second.resumeInterruptedJobs()]);

    await until(async () => expect(await statuses()).toEqual(Array(4).fill("completed")));
    expect(scrapeGame.mock.calls.map(([id]) => id).sort()).toEqual(["1", "2", "3", "4"]);
  });

  it("shares one worker between module copies, and either can stop it", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise);
    await queue.enqueueScrape("1", "A");
    await until(() => expect(scrapeGame).toHaveBeenCalled());
    const other = await loadQueue();
    await other.enqueueScrape("2", "B");

    expect((await other.getQueueStatus()).isProcessing).toBe(true);
    expect(await other.cancelQueue()).toEqual({ cancelled: 1, stopping: true });
    expect((await queue.getQueueStatus()).isStopping).toBe(true);

    scrape.resolve(true);
    await idle();
    expect(await statuses()).toEqual(["completed", "cancelled"]);
    expect(scrapeGame).toHaveBeenCalledTimes(1);
  });

  it("runs a job queued between Cancel and the worker stopping", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise);
    await queue.enqueueScrape("1", "A");
    await until(() => expect(scrapeGame).toHaveBeenCalled());

    const cancelled = queue.cancelQueue();
    const queued = queue.enqueueScrape("2", "B");
    await Promise.all([cancelled, queued]);
    scrape.resolve(true);

    await until(async () => expect(await statuses()).toEqual(["completed", "completed"]));
  });

  it("runs a job queued just as the worker finds nothing left", async () => {
    const findMany = prisma.scrapeJob.findMany.bind(prisma.scrapeJob);
    let raced = false;
    const spy = vi.spyOn(prisma.scrapeJob, "findMany").mockImplementation(((
      args: Parameters<typeof findMany>[0]
    ) => {
      const nextJobs = args?.where?.status === "pending";
      if (!nextJobs || raced || !scrapeGame.mock.calls.length) return findMany(args);
      raced = true;
      return queue.enqueueScrape("2", "B").then(() => []);
    }) as never);

    await queue.enqueueScrape("1", "A");

    await until(async () => expect(await statuses()).toEqual(["completed", "completed"]));
    spy.mockRestore();
  });

  it("does not retry a job that fails after Cancel", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise);
    await queue.enqueueScrape("1", "A");
    await until(() => expect(scrapeGame).toHaveBeenCalled());

    await queue.cancelQueue();
    scrape.reject(new BggError("BGG_UPSTREAM", "down"));

    await idle();
    expect(await statuses()).toEqual(["cancelled"]);
  });

  it("keeps the queue moving when Cancel cannot be written", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise);
    // Added without waking the worker, so nothing else wakes it again
    await addJob("1");
    await queue.resumeInterruptedJobs();
    await until(() => expect(scrapeGame).toHaveBeenCalled());
    await addJob("2");
    const spy = vi
      .spyOn(prisma.scrapeJob, "updateMany")
      .mockRejectedValueOnce(new Error("db down"));

    await expect(queue.cancelQueue()).rejects.toThrow("db down");
    scrape.resolve(true);

    await until(async () => expect(await statuses()).toEqual(["completed", "completed"]));
    spy.mockRestore();
  });

  it("creates one job for simultaneous requests for the same game", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise);

    const jobs = await Promise.all([1, 2, 3].map(() => queue.enqueueScrape("1", "A")));

    expect(new Set(jobs.map((j) => j.id)).size).toBe(1);
    expect(await statuses()).toHaveLength(1);
    scrape.resolve(true);
  });

  it("keeps a request made after Cancel for the game still running, if that run fails", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise);
    await queue.enqueueScrape("1", "A");
    await until(() => expect(scrapeGame).toHaveBeenCalled());

    await queue.cancelQueue();
    await queue.enqueueScrape("1", "A");
    scrape.reject(new BggError("BGG_AUTH", "bad token")); // not retried by itself

    await until(async () => expect(await statuses()).toEqual(["completed"]));
    expect(scrapeGame).toHaveBeenCalledTimes(2);
  });

  it("drops that request if Cancel is pressed again", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise);
    await queue.enqueueScrape("1", "A");
    await until(() => expect(scrapeGame).toHaveBeenCalled());

    await queue.cancelQueue();
    await queue.enqueueScrape("1", "A");
    await queue.cancelQueue();
    scrape.reject(new BggError("BGG_UPSTREAM", "down"));

    await idle();
    expect(await statuses()).toEqual(["cancelled"]);
  });

  it("releases a job once the database is back, if it could not be at first", async () => {
    fakePauses();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = new Error("db down");
    scrapeGame.mockImplementationOnce(async () => {
      // The "completed" write, the failure write and the first release all throw
      vi.spyOn(prisma.scrapeJob, "update").mockRejectedValueOnce(down);
      vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(down);
      vi.spyOn(prisma.scrapeJob, "updateMany").mockRejectedValueOnce(down);
      return true;
    });
    await addJob("1");

    await queue.resumeInterruptedJobs();

    await afterPauses(async () => expect(await statuses()).toEqual(["completed"]));
    vi.restoreAllMocks();
  });

  it("carries on after the database fails for one job", async () => {
    fakePauses();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    scrapeGame.mockImplementationOnce(async () => {
      // Both the "completed" write and the failure write for job 1 will throw
      vi.spyOn(prisma.scrapeJob, "update").mockRejectedValueOnce(new Error("db down"));
      vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("db down"));
      return true;
    });
    await addJob("1");
    await addJob("2");

    await queue.resumeInterruptedJobs();

    await afterPauses(async () => expect(await statuses()).toEqual(["completed", "completed"]));
    expect(error).toHaveBeenCalledWith("[ScrapeQueue] Queue error:", expect.anything());
    vi.restoreAllMocks();
  });

  it("recovers jobs cut off by a restart, but not one a live worker holds", async () => {
    await addJob("1", "processing");
    await queue.resumeInterruptedJobs();
    await until(async () => expect(await statuses()).toEqual(["completed"]));
    await idle();

    const scrape = deferred();
    scrapeGame.mockReset().mockReturnValueOnce(scrape.promise).mockResolvedValue(true);
    await queue.enqueueScrape("2", "B");
    await until(() => expect(scrapeGame).toHaveBeenCalled());
    await (await loadQueue()).resumeInterruptedJobs();

    expect(await statuses()).toEqual(["completed", "processing"]);
    scrape.resolve(true);
    await idle();
    expect(scrapeGame).toHaveBeenCalledTimes(1);
  });

  it("hands the current job back on shutdown, without using up a retry", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise);
    await queue.enqueueScrape("1", "A");
    await until(() => expect(scrapeGame).toHaveBeenCalled());
    await addJob("2");

    await queue.stopQueue(50);
    // Released by stopQueue itself: the scrape has not come back
    expect(await statuses()).toEqual(["pending", "pending"]);
    scrape.reject(new BggError("BGG_UPSTREAM", "connection closed"));
    await idle();

    expect(await statuses()).toEqual(["pending", "pending"]);
    expect((await prisma.scrapeJob.findMany()).map((j) => j.retryCount)).toEqual([0, 0]);

    delete globals.scrapeQueue; // the next process
    queue = await loadQueue();
    await queue.resumeInterruptedJobs();
    await until(async () => expect(await statuses()).toEqual(["completed", "completed"]));
  });

  const ids = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1).padStart(2, "0"));
  const games = (n: number) => ids(n).map((id) => ({ id, name: id }));
  const jobs = () => prisma.scrapeJob.findMany({ orderBy: { gameId: "asc" } });
  const requests = () => scrapeGames.mock.calls.map(([batch]) => batch.length);

  it("scrapes a long list twenty games to a request", async () => {
    await queue.enqueueScrapeMany(games(45));

    await idle();
    expect(requests()).toEqual([20, 20, 5]);
    expect(await statuses()).toEqual(Array(45).fill("completed"));
  });

  it("retries only the game that failed, on its own", async () => {
    fakePauses();
    let tries = 0;
    scrapeGame.mockImplementation(async (id) => id !== "02" || ++tries > 1);

    await queue.enqueueScrapeMany(games(3));

    await afterPauses(async () => expect(await statuses()).toEqual(Array(3).fill("completed")));
    expect(scrapeGames.mock.calls.map(([batch]) => batch)).toEqual([["01", "02", "03"], ["02"]]);
    expect((await jobs()).map((j) => j.retryCount)).toEqual([0, 1, 0]);
  });

  it("does not charge a shared request that failed, and tries each game alone", async () => {
    fakePauses();
    vi.spyOn(console, "error").mockImplementation(() => {});
    scrapeGames.mockRejectedValueOnce(new BggError("BGG_UPSTREAM", "unreadable"));

    await queue.enqueueScrapeMany(games(3));

    await afterPauses(async () => expect(await statuses()).toEqual(Array(3).fill("completed")));
    expect(requests()).toEqual([3, 1, 1, 1]);
    expect((await jobs()).map((j) => j.retryCount)).toEqual([0, 0, 0]);
    vi.restoreAllMocks();
  });

  it.each([
    ["Cancel", (q: Queue) => q.cancelQueue(), "cancelled"],
    ["shutdown", (q: Queue) => q.stopQueue(3000), "pending"],
  ])("ends a rate limit pause at once on %s", async (_, stop, status) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    scrapeGames.mockRejectedValueOnce(new BggError("BGG_RATE_LIMITED", "slow down"));

    await queue.enqueueScrapeMany(games(3));
    await until(async () =>
      expect((await jobs()).map((j) => j.error)).toEqual(Array(3).fill("slow down"))
    );
    const started = Date.now();
    await stop(queue);

    await idle();
    expect(Date.now() - started).toBeLessThan(1500);
    expect(await statuses()).toEqual(Array(3).fill(status));
    expect((await jobs()).map((j) => j.retryCount)).toEqual([0, 0, 0]);
    vi.restoreAllMocks();
  });

  it("fails the whole request's jobs at once when the token is rejected", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    scrapeGames.mockRejectedValueOnce(new BggError("BGG_AUTH", "bad token"));

    await queue.enqueueScrapeMany(games(3));

    await idle();
    expect(requests()).toEqual([3]);
    expect((await jobs()).map((j) => j.error)).toEqual(
      Array(3).fill("Failed after 1 attempt(s): bad token")
    );
    vi.restoreAllMocks();
  });

  it("lets the request in progress finish on Cancel, and drops the rest", async () => {
    const scrape = deferred();
    scrapeGame.mockReturnValueOnce(scrape.promise).mockResolvedValue(false);
    await queue.enqueueScrapeMany(games(25));
    await until(() => expect(scrapeGame).toHaveBeenCalled());
    expect((await queue.getQueueStatus()).currentBatch).toMatchObject({
      processing: 20,
      pending: 5,
    });

    expect(await queue.cancelQueue()).toEqual({ cancelled: 5, stopping: true });
    scrape.resolve(true);

    await idle();
    // The one that got data is done; those that failed are not retried
    expect(await statuses()).toEqual(["completed", ...Array(24).fill("cancelled")]);
    expect(requests()).toEqual([20]);
  });

  it("resumes a whole interrupted request, still as one", async () => {
    for (const id of ids(3)) await addJob(id, "processing");

    await queue.resumeInterruptedJobs();

    await until(async () => expect(await statuses()).toEqual(Array(3).fill("completed")));
    expect(requests()).toEqual([3]);
  });

  describe("when the database fails after Cancel", () => {
    /** Cancel while two games are being fetched, then fail the write of the result */
    async function cancelThenBreak({ askAgain = false, releaseFails = 0 } = {}) {
      fakePauses();
      vi.spyOn(console, "error").mockImplementation(() => {});
      const scrape = deferred();
      scrapeGame.mockReturnValueOnce(scrape.promise);
      await queue.enqueueScrapeMany(games(2));
      await until(() => expect(scrapeGame).toHaveBeenCalled());
      await queue.cancelQueue();
      if (askAgain) await queue.enqueueScrape("02", "B");

      const down = new Error("db down");
      vi.spyOn(prisma.scrapeJob, "update").mockRejectedValueOnce(down);
      const release = vi.spyOn(prisma.scrapeJob, "updateMany");
      for (let i = 0; i < releaseFails; i++) release.mockRejectedValueOnce(down);
      scrape.resolve(true);
    }
    const settled = (expected: string[]) =>
      afterPauses(async () => {
        expect((await queue.getQueueStatus()).isProcessing).toBe(false);
        expect(await statuses()).toEqual(expected);
        expect((await jobs()).map((j) => j.retryCount)).toEqual(expected.map(() => 0));
      });
    afterEach(() => vi.restoreAllMocks());

    it("cancels the jobs it could not finish", async () => {
      await cancelThenBreak();
      await settled(["cancelled", "cancelled"]);
      expect(scrapeGames).toHaveBeenCalledTimes(1);
    });

    it("runs the one asked for again", async () => {
      await cancelThenBreak({ askAgain: true });
      await settled(["cancelled", "completed"]);
    });

    it("stays until the database lets go, rather than leave them to run later", async () => {
      await cancelThenBreak({ releaseFails: 1 });
      await settled(["cancelled", "cancelled"]);
    });
  });

  it("does not charge a retry for a database error", async () => {
    fakePauses();
    vi.spyOn(console, "error").mockImplementation(() => {});
    scrapeGame.mockImplementationOnce(async () => {
      vi.spyOn(prisma.scrapeJob, "update").mockRejectedValueOnce(new Error("db down"));
      return true;
    });
    await addJob("1");

    await queue.resumeInterruptedJobs();

    await afterPauses(async () => expect(await statuses()).toEqual(["completed"]));
    expect((await jobs()).map((j) => j.retryCount)).toEqual([0]);
    vi.restoreAllMocks();
  });

  // The wait blocks this thread, so another process has to hold the lock
  it.each([
    ["a query", () => addJob("1")],
    ["a transaction", () => prisma.$transaction((tx) => tx.scrapeJob.create({ data: { gameId: "1", gameName: "1" } }))],
  ])("waits out another connection's write lock in %s", async (_, write) => {
    const holder = spawn(process.execPath, [
      "-e",
      `const Database = require("libsql");
       const db = new Database(${JSON.stringify(file)});
       db.exec("BEGIN EXCLUSIVE");
       process.stdout.write("locked");
       setTimeout(() => db.exec("COMMIT"), 700);`,
    ]);
    const exited = once(holder, "exit");
    await once(holder.stdout, "data");
    const started = Date.now();

    await write();

    expect(Date.now() - started).toBeGreaterThan(300);
    expect(await statuses()).toEqual(["pending"]);
    await exited;
  });
});
