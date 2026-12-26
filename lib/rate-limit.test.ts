// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  ACCOUNT_FREE_FAILURES,
  ACCOUNT_INTERVAL_MS,
  ACCOUNT_MAX_EXEMPT,
  IP_ACCOUNT_FREE_FAILURES,
  IP_MAX_FAILURES,
  SlidingWindow,
  WINDOW_MS,
  resetLoginLimiter,
  startLoginAttempt,
} from "./rate-limit";
import { getClientIp } from "./client-ip";
import { passwordError } from "./password-policy";

const attempt = (now: number, source: Partial<Parameters<typeof startLoginAttempt>[0]> = {}) =>
  startLoginAttempt({ account: "a@x", ip: null, device: null, ...source }, now);

const fail = (times: number, source: Parameters<typeof attempt>[1] = {}) => {
  for (let i = 0; i < times; i++) expect(attempt(i, source).allowed).toBe(true);
};

describe("lib/rate-limit", () => {
  beforeEach(resetLoginLimiter);

  it("should slow an account down once the free failures are spent", () => {
    fail(ACCOUNT_FREE_FAILURES);

    expect(attempt(100)).toEqual({ allowed: false, retryAfterSeconds: 10 });
    expect(attempt(100 + ACCOUNT_INTERVAL_MS).allowed).toBe(true);
  });

  /** Guessers polling every 100ms; returns how many guesses got through */
  const poll = (ips: string[], from: number, to: number) => {
    let guesses = 0;
    for (let now = from; now < to; now += 100) {
      for (const ip of ips) if (attempt(now, { ip }).allowed) guesses++;
    }
    return guesses;
  };
  const addresses = (n: number) => Array.from({ length: n }, (_, i) => `10.0.${i >> 8}.${i & 255}`);

  it("should let the owner in while attackers poll, mistypes included", () => {
    const attackers = addresses(10);
    poll(attackers, 0, 60_000);

    for (let i = 1; i <= IP_ACCOUNT_FREE_FAILURES; i++) {
      poll(attackers, 60_000 + i * 1000, 60_000 + (i + 1) * 1000);
      expect(attempt(60_000 + (i + 1) * 1000, { ip: "192.0.2.1" }).allowed).toBe(true);
    }
  });

  it("should bound guesses from many addresses, and still admit a known device", () => {
    const guesses = poll(addresses(500), 0, 60_000);

    expect(guesses).toBeLessThanOrEqual(ACCOUNT_FREE_FAILURES + ACCOUNT_MAX_EXEMPT + 6);
    // The documented limit: a new browser now competes for the shared slot
    expect(attempt(59_999, { ip: "192.0.2.1" }).allowed).toBe(false);
    expect(attempt(59_999, { ip: "192.0.2.1", device: "d1" }).allowed).toBe(true);
  });

  it("should give one IPv6 /48 one set of extra tries", () => {
    fail(ACCOUNT_FREE_FAILURES);
    const rotating = Array.from({ length: 50 }, (_, i) => `2001:db8:1:${i.toString(16)}::/64`);

    expect(rotating.filter((ip) => attempt(100, { ip }).allowed)).toHaveLength(
      IP_ACCOUNT_FREE_FAILURES
    );
    expect(attempt(100, { ip: "2001:db8:2:0::/64" }).allowed).toBe(true);
  });

  it("should cap one IP across accounts until the window passes", () => {
    for (let i = 0; i < IP_MAX_FAILURES; i++) attempt(0, { account: `${i}@x`, ip: "10.0.0.1" });

    expect(attempt(1, { account: "new@x", ip: "10.0.0.1" }).allowed).toBe(false);
    expect(attempt(WINDOW_MS, { account: "new@x", ip: "10.0.0.1" }).allowed).toBe(true);
  });

  it("should not count successful logins", () => {
    for (let i = 0; i < ACCOUNT_FREE_FAILURES * 3; i++) {
      const result = attempt(i, { ip: "10.0.0.1" });
      expect(result.allowed).toBe(true);
      if (result.allowed) result.refund();
    }
  });

  it("should count a known device on its own", () => {
    fail(ACCOUNT_FREE_FAILURES);
    fail(ACCOUNT_FREE_FAILURES, { device: "d1" });

    expect(attempt(100, { device: "d1" }).allowed).toBe(false);
    expect(attempt(100, { device: "d2" }).allowed).toBe(true);
  });

  it("should stay bounded", () => {
    const window = new SlidingWindow(2, WINDOW_MS, 3);
    for (let i = 0; i < 10; i++) window.add(`k${i}`, i);
    window.add("k9", 10);
    window.add("k9", 11);

    expect(window.size).toBe(3);
    expect(window.recent("k9", 12)).toEqual([10, 11]);
  });
});

describe("lib/client-ip", () => {
  afterEach(() => vi.unstubAllEnvs());

  const ip = (hops: string | undefined, forwarded?: string) => {
    vi.stubEnv("TRUST_PROXY", hops);
    return getClientIp(new Headers(forwarded ? { "x-forwarded-for": forwarded } : {}));
  };

  it("should warn once about an invalid TRUST_PROXY", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    ip("true", "1.2.3.4");
    ip("true", "1.2.3.4");

    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it.each([undefined, "0", "nope", "-1"])("should ignore the header with TRUST_PROXY=%s", (hops) => {
    expect(ip(hops, "1.2.3.4")).toBeNull();
  });

  it("should take the entry added by the outermost trusted proxy", () => {
    expect(ip("1", "6.6.6.6, 1.2.3.4")).toBe("1.2.3.4");
    expect(ip("2", "6.6.6.6, 1.2.3.4, 10.0.0.1")).toBe("1.2.3.4");
  });

  it("should give up on a missing, short or garbage header", () => {
    expect(ip("1")).toBeNull();
    expect(ip("2", "1.2.3.4")).toBeNull();
    expect(ip("1", "not-an-ip")).toBeNull();
  });

  it("should group IPv6 by /64 and unwrap mapped IPv4", () => {
    expect(ip("1", "2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(ip("1", "2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ip("1", "::ffff:1.2.3.4")).toBe("1.2.3.4");
  });
});

describe("lib/password-policy", () => {
  it("should require 10 characters and at most 72 bytes", () => {
    expect(passwordError("123456789")).toContain("at least 10");
    expect(passwordError("1234567890")).toBeNull();
    expect(passwordError("é".repeat(36))).toBeNull();
    expect(passwordError("é".repeat(37))).toContain("at most 72 bytes");
    expect(passwordError(1234567890)).not.toBeNull();
  });
});
