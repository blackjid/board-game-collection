import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * "This browser has logged in to this account before": lets the rate limiter
 * tell the owner from someone guessing. Keyed with the password hash, so it needs
 * no server secret, survives restarts and dies when the password changes. It
 * grants no access by itself.
 */

export const DEVICE_COOKIE_NAME = "login_device";

export function deviceCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/api/auth",
    maxAge: 180 * 24 * 60 * 60,
  };
}

function sign(nonce: string, passwordHash: string) {
  return createHmac("sha256", passwordHash).update(nonce).digest("base64url");
}

export function createDeviceToken(passwordHash: string): string {
  const nonce = randomBytes(16).toString("base64url");
  return `${nonce}.${sign(nonce, passwordHash)}`;
}

/** The token's id if it was issued for this password, else null */
export function readDeviceToken(token: string | undefined, passwordHash: string): string | null {
  const [nonce, signature] = token?.split(".") ?? [];
  if (!nonce || !signature) return null;
  const expected = Buffer.from(sign(nonce, passwordHash));
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? nonce : null;
}
