/**
 * A play's day and month, read in UTC like the statistics (see lib/stats.ts).
 * The dialogs save noon of the chosen day in the browser's zone, so at UTC+13
 * and +14 a play lands on the day before. Client-safe.
 */

/** "2026-12-27" */
export const dayKey = (date: Date | string) => new Date(date).toISOString().slice(0, 10);

/** Format a day ("2026-12-27") or a month ("2026-12") key */
export function formatKey(key: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(key));
}
