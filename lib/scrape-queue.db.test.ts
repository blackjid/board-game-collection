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

const scrapeGame = vi.hoisted(() => vi.fn<(gameId: string) => Promise<boolean>>());
vi.mock("./sync", () => ({ scrapeGame }));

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
    delete globals.scrapeQueue;
    await prisma.scrapeJob.deleteMany();
    queue = await loadQueue();
  });

  afterEach(async () => {
    await queue.cancelQueue();
    await idle();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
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
    const findFirst = prisma.scrapeJob.findFirst.bind(prisma.scrapeJob);
    let raced = false;
    const spy = vi.spyOn(prisma.scrapeJob, "findFirst").mockImplementation(((
      args: Parameters<typeof findFirst>[0]
    ) => {
      const nextJob = args?.where?.status === "pending";
      if (!nextJob || raced || !scrapeGame.mock.calls.length) return findFirst(args);
      raced = true;
      return queue.enqueueScrape("2", "B").then(() => null);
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
    // Both already waiting, so nothing else wakes the worker again
    await addJob("1");
    await addJob("2");
    await queue.resumeInterruptedJobs();
    await until(() => expect(scrapeGame).toHaveBeenCalled());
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

    await until(async () => expect(await statuses()).toEqual(["completed"]));
    vi.restoreAllMocks();
  });

  it("carries on after the database fails for one job", async () => {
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

    await until(async () => expect(await statuses()).toEqual(["completed", "completed"]));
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
    scrape.reject(new BggError("BGG_UPSTREAM", "connection closed"));
    await idle();

    expect(await statuses()).toEqual(["pending", "pending"]);
    expect((await prisma.scrapeJob.findMany()).map((j) => j.retryCount)).toEqual([0, 0]);

    delete globals.scrapeQueue; // the next process
    queue = await loadQueue();
    await queue.resumeInterruptedJobs();
    await until(async () => expect(await statuses()).toEqual(["completed", "completed"]));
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
