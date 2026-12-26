import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * One-time secret for creating the first admin, so whoever finds a fresh
 * production install cannot claim it. SETUP_TOKEN if set (20+ characters), else
 * generated at first need and printed to the server log. Useless once a user exists.
 */

const MIN_ENV_TOKEN_LENGTH = 20;

const globalForSetup = globalThis as unknown as {
  setupToken?: string;
  setupTokenWarned?: boolean;
};

export function setupTokenRequired(): boolean {
  return process.env.NODE_ENV === "production";
}

export function getSetupToken(): string {
  const fromEnv = process.env.SETUP_TOKEN?.trim();
  if (fromEnv && fromEnv.length >= MIN_ENV_TOKEN_LENGTH) return fromEnv;
  if (fromEnv && !globalForSetup.setupTokenWarned) {
    globalForSetup.setupTokenWarned = true;
    console.warn(
      `[Setup] Ignoring SETUP_TOKEN: it needs at least ${MIN_ENV_TOKEN_LENGTH} characters. Using a generated one.`
    );
  }

  if (!globalForSetup.setupToken) {
    globalForSetup.setupToken = randomBytes(24).toString("base64url");
    console.log(
      `[Setup] No users yet. Setup token for the first admin account: ${globalForSetup.setupToken}`
    );
  }
  return globalForSetup.setupToken;
}

export function isValidSetupToken(value: unknown): boolean {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  const expected = digest(getSetupToken());
  return typeof value === "string" && timingSafeEqual(digest(value.trim()), expected);
}
