import { describe, it, expect, vi } from "vitest";
import prisma from "@/lib/prisma";
import { BggError } from "@/lib/bgg/errors";
import { cancelQueue, enqueueScrape, resumeInterruptedJobs } from "./scrape-queue";
import { scrapeGame } from "./sync";

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(async function (this: unknown, fn: (tx: unknown) => unknown) {
      return fn(this);
    }),
    scrapeJob: {
      findFirst: vi.fn(),
      create: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));

vi.mock("./sync", () => ({
  scrapeGame: vi.fn().mockRejectedValue(new BggError("BGG_AUTH", "bad token")),
}));

describe("scrape queue", () => {
  it("fails a job at once, with the reason, when the BGG token is rejected", async () => {
    vi.useFakeTimers();
    vi.mocked(prisma.scrapeJob.updateMany).mockResolvedValue({ count: 1 }); // the claim
    vi.mocked(prisma.scrapeJob.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.scrapeJob.count).mockResolvedValue(1);
    vi.mocked(prisma.scrapeJob.findFirst)
      .mockResolvedValueOnce({
        id: "job-1",
        gameId: "1",
        gameName: "A",
        retryCount: 0,
        maxRetries: 3,
      } as never)
      .mockResolvedValue(null);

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
    // A tiny in-memory job table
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
    vi.mocked(scrapeGame)
      .mockReset()
      .mockRejectedValueOnce(new BggError("BGG_RATE_LIMITED", "slow down", 300_000))
      .mockResolvedValue(true);

    await enqueueScrape("1", "A");
    await vi.advanceTimersByTimeAsync(10); // now pausing for 5 minutes
    await cancelQueue();
    await enqueueScrape("2", "B");
    await vi.advanceTimersByTimeAsync(5_000);

    expect(jobs.map((j) => j.status)).toEqual(["cancelled", "completed"]);
    vi.useRealTimers();
  });
});
