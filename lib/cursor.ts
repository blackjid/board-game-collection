import { HttpError } from "./http-error";


/**
 * Keyset cursor for newest-first lists ordered by (date, id). It carries the
 * values, not a row to look up, so it still works after that row is deleted.
 */
export function encodeCursor(date: Date | string, id: string): string {
  return `${new Date(date).toISOString()}_${id}`;
}

/** Throws a 400 HttpError */
export function decodeCursor(cursor: string): { date: Date; id: string } {
  const split = cursor.indexOf("_");
  const date = new Date(cursor.slice(0, split));
  if (split < 0 || Number.isNaN(date.getTime())) throw new HttpError("Invalid cursor", 400);
  return { date, id: cursor.slice(split + 1) };
}
