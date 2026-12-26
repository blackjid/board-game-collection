// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { register } from "./instrumentation";

const resumeInterruptedJobs = vi.fn();
vi.mock("@/lib/scrape-queue", () => ({
  resumeInterruptedJobs: () => resumeInterruptedJobs(),
  cleanupOldJobs: vi.fn(),
}));
vi.mock("@/lib/sync", () => ({ isSyncDue: vi.fn(), runScheduledSync: vi.fn() }));

describe("register", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  const run = async (disabled: string) => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("DISABLE_SCHEDULER", disabled);
    await register();
  };

  it.each(["1", "true", " YES ", "On"])("starts nothing for %s", async (value) => {
    await run(value);

    expect(vi.getTimerCount()).toBe(0);
    expect(resumeInterruptedJobs).not.toHaveBeenCalled();
  });

  it("warns about an unknown value and starts them", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await run("maybe");

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"maybe"'));
    expect(vi.getTimerCount()).toBeGreaterThan(0);
  });

  it.each(["", "0", "false"])("starts them for '%s'", async (value) => {
    await run(value);

    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(resumeInterruptedJobs).toHaveBeenCalled();
  });
});
