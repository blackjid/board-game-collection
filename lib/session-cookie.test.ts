import { describe, it, expect, vi, afterEach } from "vitest";

describe("SESSION_EXPIRY_DAYS", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ["1", 1],
    ["7", 7],
    ["400", 400],
    ["", 30],
    ["0", 30],
    ["-5", 30],
    ["401", 30],
    ["2.5", 30],
    ["7d", 30],
    ["abc", 30],
  ])("%j gives %i days", async (value, days) => {
    vi.stubEnv("SESSION_EXPIRY_DAYS", value);
    vi.resetModules();
    const { SESSION_EXPIRY_DAYS } = await import("./session-cookie");

    expect(SESSION_EXPIRY_DAYS).toBe(days);
  });
});
