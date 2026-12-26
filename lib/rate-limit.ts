/**
 * In-memory login limiter (single pod; a restart forgets everything).
 *
 * - Per IP: a hard cap on failures.
 * - Per account: after the free failures, attempts share one slot per interval.
 *   An IP still gets its own first few tries on top, so someone else's guessing
 *   does not use up the owner's. Those extra tries are capped per account, keyed
 *   on /48 for IPv6, to bound guessing from many addresses.
 * - A browser that has logged in before (device cookie, lib/login-device.ts) is
 *   counted on its own and ignores all of the above.
 *
 * This is not a guarantee against lockout. A browser with no device cookie can be
 * kept out for as long as an attack lasts, if the attacker has enough addresses
 * to spend the extra tries, or if no client IP is known (TRUST_PROXY unset): then
 * only the shared slot exists, and whoever asks first takes it.
 */

export const WINDOW_MS = 15 * 60 * 1000;
export const IP_MAX_FAILURES = 20;
export const ACCOUNT_FREE_FAILURES = 10;
export const ACCOUNT_INTERVAL_MS = 10 * 1000;
export const IP_ACCOUNT_FREE_FAILURES = 5;
export const ACCOUNT_MAX_EXEMPT = 100;
export const MAX_KEYS = 10_000;

/** Timestamps per key; bounded in keys (oldest dropped) and in entries per key */
export class SlidingWindow {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = WINDOW_MS,
    private readonly maxKeys = MAX_KEYS
  ) {}

  get size() {
    return this.hits.size;
  }

  recent(key: string, now: number): number[] {
    const times = (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs);
    if (times.length === 0) this.hits.delete(key);
    return times;
  }

  add(key: string, now: number) {
    const times = [...this.recent(key, now), now].slice(-this.limit);
    // Re-insert so eviction drops the least recently used key
    this.hits.delete(key);
    this.hits.set(key, times);
    if (this.hits.size > this.maxKeys) {
      this.hits.delete(this.hits.keys().next().value!);
    }
  }

  remove(key: string, time: number) {
    const times = this.hits.get(key);
    const index = times?.lastIndexOf(time) ?? -1;
    if (index >= 0) times!.splice(index, 1);
  }

  clear() {
    this.hits.clear();
  }
}

function createWindows() {
  return {
    ip: new SlidingWindow(IP_MAX_FAILURES),
    account: new SlidingWindow(ACCOUNT_FREE_FAILURES),
    pair: new SlidingWindow(IP_ACCOUNT_FREE_FAILURES),
    exempt: new SlidingWindow(ACCOUNT_MAX_EXEMPT),
    device: new SlidingWindow(ACCOUNT_FREE_FAILURES),
  };
}

// Route handlers can be bundled separately; share one state per process
const globalForLimiter = globalThis as unknown as {
  loginWindows?: ReturnType<typeof createWindows>;
};
const windows = (globalForLimiter.loginWindows ??= createWindows());

export function resetLoginLimiter() {
  Object.values(windows).forEach((w) => w.clear());
}

export interface LoginSource {
  account: string;
  ip: string | null;
  device: string | null;
}

export type LoginAttempt =
  | { allowed: false; retryAfterSeconds: number }
  | { allowed: true; refund: () => void };

/** A /64 is one subscriber at best; rotating within a /48 should not help */
function exemptionSource(ip: string): string {
  return ip.endsWith("::/64") ? `${ip.split(":").slice(0, 3).join(":")}::/48` : ip;
}

/**
 * Call before checking the password. The attempt counts as a failure right away,
 * so parallel requests cannot slip past; call refund() to take it back.
 */
export function startLoginAttempt(
  { account, ip, device }: LoginSource,
  now = Date.now()
): LoginAttempt {
  const reject = (waitMs: number): LoginAttempt => ({
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
  });
  const counted: [SlidingWindow, string][] = [];

  if (device) {
    const own = windows.device.recent(device, now);
    if (own.length >= ACCOUNT_FREE_FAILURES) return reject(own[0] + WINDOW_MS - now);
    counted.push([windows.device, device]);
  } else {
    if (ip) {
      const fromIp = windows.ip.recent(ip, now);
      if (fromIp.length >= IP_MAX_FAILURES) return reject(fromIp[0] + WINDOW_MS - now);
      counted.push([windows.ip, ip]);
    }

    const failures = windows.account.recent(account, now);
    const hot = failures.length >= ACCOUNT_FREE_FAILURES;
    let exempt = false;
    if (ip) {
      const pair = `${exemptionSource(ip)} ${account}`;
      exempt =
        hot &&
        windows.pair.recent(pair, now).length < IP_ACCOUNT_FREE_FAILURES &&
        windows.exempt.recent(account, now).length < ACCOUNT_MAX_EXEMPT;
      counted.push([windows.pair, pair]);
    }

    if (exempt) {
      // Leaves the shared slot's clock alone
      counted.push([windows.exempt, account]);
    } else {
      const wait = hot ? failures[failures.length - 1] + ACCOUNT_INTERVAL_MS - now : 0;
      if (wait > 0) return reject(wait);
      counted.push([windows.account, account]);
    }
  }

  counted.forEach(([window, key]) => window.add(key, now));
  return {
    allowed: true,
    refund: () => counted.forEach(([window, key]) => window.remove(key, now)),
  };
}
