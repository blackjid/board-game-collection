import { describe, it, expect, vi } from "vitest";
import prisma from "@/lib/prisma";
import { BggError } from "@/lib/bgg/errors";
import { cancelQueue, enqueueScrape, resumeInterruptedJobs } from "./scrape-queue";
import { scrapeGames } from "./scrape";

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(async function (this: unknown, fn: (tx: unknown) => unknown) {
      return fn(this);
    }),
    scrapeJob: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));

vi.mock("./scrape", () => ({
  scrapeGames: vi.fn().mockRejectedValue(new BggError("BGG_AUTH", "bad token")),
}));

/** A tiny in-memory job table behind the Prisma mock */
function memoryTable() {
  type Job = { id: string; gameId: string; status: string; [key: string]: unknown };
  const jobs: Job[] = [];
  const matches = (job: Job, status: unknown) =>
    typeof status === "string"
      ? job.status === status
      : (status as { in: string[] }).in.includes(job.status);
  const db = prisma.scrapeJob;
  vi.mocked(db.findFirst).mockImplementation((async ({ where }: never) => {
    const { gameId, status } = where as { gameId?: string; status: unknown };
    const job = jobs.find((j) => matches(j, status) && (!gameId || j.gameId === gameId));
    return job ? { ...job } : null;
  }) as never);
  vi.mocked(db.findMany).mockImplementation((async () =>
    jobs.filter((j) => matches(j, "pending")).map((j) => ({ ...j }))) as never);
  vi.mocked(db.create).mockImplementation((async ({ data }: never) => {
    const job = { retryCount: 0, ...(data as object), id: `job-${jobs.length}` } as unknown as Job;
    jobs.push(job);
    return job;
  }) as never);
  vi.mocked(db.update).mockImplementation((async ({ where, data }: never) => {
    Object.assign(jobs.find((j) => j.id === (where as { id: string }).id)!, data);
  }) as never);
  vi.mocked(db.updateMany).mockImplementation((async ({ where, data }: never) => {
    const { id, status } = where as { id?: string; status: unknown };
    const hit = jobs.filter((j) => matches(j, status) && (!id || j.id === id));
    hit.forEach((j) => Object.assign(j, data));
    return { count: hit.length };
  }) as never);
  vi.mocked(db.count).mockImplementation((async ({ where }: never) =>
    jobs.filter((j) => matches(j, (where as { status: unknown }).status)).length) as never);
  return jobs;
}

describe("scrape queue", () => {
  it("fails a job at once, with the reason, when the BGG token is rejected", async () => {
    vi.useFakeTimers();
    vi.mocked(prisma.scrapeJob.updateMany).mockResolvedValue({ count: 1 }); // the claim
    vi.mocked(prisma.scrapeJob.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.scrapeJob.count).mockResolvedValue(1);
    vi.mocked(prisma.scrapeJob.findMany)
      .mockResolvedValueOnce([
        { id: "job-1", gameId: "1", gameName: "A", retryCount: 0, maxRetries: 3 },
      ] as never)
      .mockResolvedValue([]);

    await resumeInterruptedJobs();
    await vi.runAllTimersAsync();

    expect(prisma.scrapeJob.update).toHaveBeenLastCalledWith({
      where: { id: "job-1" },
      data: expect.objectContaining({
        status: "failed",
        error: "Failed after 1 attempt(s): bad token",
      }),
    });
    vi.useRealTimers();
  });

  it("runs a job queued after Stop, without waiting out the retry pause", async () => {
    vi.useFakeTimers();
    const jobs = memoryTable();
    vi.mocked(scrapeGames)
      .mockReset()
      .mockRejectedValueOnce(new BggError("BGG_RATE_LIMITED", "slow down", 300_000))
      .mockResolvedValue(new Map());

    await enqueueScrape("1", "A");
    await vi.advanceTimersByTimeAsync(10); // now pausing for 5 minutes
    await cancelQueue();
    await enqueueScrape("2", "B");
    await vi.advanceTimersByTimeAsync(5_000);

    expect(jobs.map((j) => j.status)).toEqual(["cancelled", "completed"]);
    vi.useRealTimers();
  });

  it("waits longer each time BGG says to slow down, and starts over after a success", async () => {
    vi.useFakeTimers();
    const jobs = memoryTable();
    const limited = (retryAfterMs?: number) =>
      new BggError("BGG_RATE_LIMITED", "slow down", retryAfterMs);
    const sentAt: number[] = [];
    const answers: (BggError | null)[] = [
      ...Array.from({ length: 8 }, () => limited()),
      limited(2 * 60 * 60 * 1000), // a longer Retry-After wins
      null,
      limited(),
    ];
    vi.mocked(scrapeGames)
      .mockReset()
      .mockImplementation(async () => {
        sentAt.push(Date.now());
        const answer = answers.shift();
        if (answer) throw answer;
        return new Map();
      });
    const minutesBetween = () =>
      sentAt.slice(1).map((at, i) => Math.round((at - sentAt[i]) / 60_000));

    await enqueueScrape("1", "A");
    await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1000);
    expect(minutesBetween()).toEqual([1, 2, 4, 8, 16, 32, 60, 60, 120]);
    expect(jobs[0]).toMatchObject({ status: "completed" });

    sentAt.length = 0;
    await enqueueScrape("2", "B");
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(minutesBetween()).toEqual([1]);
    vi.useRealTimers();
  });
});
