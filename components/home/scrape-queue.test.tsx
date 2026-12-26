import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useScrapeQueue } from "./scrape-queue";

const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const status = (pendingCount: number) => ({
  isProcessing: pendingCount > 0,
  pendingCount,
  recentJobs: [],
});

describe("useScrapeQueue", () => {
  const fetchMock = vi.fn();
  let pending = 1;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    pending = 1;
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => status(pending) }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("stops polling and refreshes once when the queue drains", async () => {
    const clear = vi.spyOn(globalThis, "clearInterval");
    renderHook(() => useScrapeQueue(true));
    await pass(4000);
    expect(router.refresh).not.toHaveBeenCalled();

    pending = 0;
    await pass(2000);
    const calls = fetchMock.mock.calls.length;

    expect(clear).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await pass(10000);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("stops polling when the page goes away", async () => {
    const { unmount } = renderHook(() => useScrapeQueue(true));
    await pass(2000);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not poll for anyone but admins", async () => {
    renderHook(() => useScrapeQueue(false));
    await pass(4000);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
