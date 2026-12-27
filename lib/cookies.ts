/**
 * Cookie utilities for persisting UI preferences (client-side)
 */

export const COOKIE_PREFIX = "bgc_"; // Board Game Collection prefix
const DEFAULT_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export interface UIPreferences {
  viewMode: "card" | "list" | "table";
  cardSize: number;
}

export const UI_DEFAULTS: UIPreferences = {
  viewMode: "card",
  cardSize: 6,
};

/**
 * Set a cookie with optional max age (client-side)
 */
function setCookie(name: string, value: string, maxAge = DEFAULT_MAX_AGE): void {
  if (typeof document === "undefined") return;

  document.cookie = `${name}=${encodeURIComponent(value)};path=/;max-age=${maxAge};SameSite=Lax`;
}

/**
 * Save a single UI preference to cookie (client-side)
 */
export function saveUIPreference<K extends keyof UIPreferences>(
  key: K,
  value: UIPreferences[K]
): void {
  setCookie(`${COOKIE_PREFIX}${key}`, String(value));
}
