/**
 * The year's shelf: how large each box stands. Client-safe: the page, the shared
 * picture and the film draw the same shelf.
 */

/** The most played box is at most this many times as tall as one played once */
const TALLEST = 2.3;

/** 1 for one play, growing more slowly than the plays: a second one adds a third */
export function boxScale(plays: number, most: number): number {
  return Math.pow(plays, Math.min(0.42, Math.log(TALLEST) / Math.log(Math.max(2, most))));
}

/** "Ann", "Ann and Bo", "Ann, Bo, Cy and 8 more" */
export function nameSome(names: string[], most = 3): string {
  const more = names.length - most;
  const parts = more > 0 ? [...names.slice(0, most), `${more} more`] : names;
  return parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
