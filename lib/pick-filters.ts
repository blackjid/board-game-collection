import { check, isObject, isText } from "./api-route";

const TIMES = ["quick", "medium", "long", "epic"];

/**
 * The filters to store with a pick session: known keys only, so a guest can't
 * fill the database through them.
 */
export function cleanFilters(filters: unknown) {
  check(isObject(filters), "filters is required");
  const { players = null, kidsPlaying = null, time = null, categories = [] } = filters;
  const { includeExpansions = false } = filters;

  check(
    (players === null ||
      (Number.isInteger(players) && (players as number) >= 0 && (players as number) <= 1000)) &&
    (kidsPlaying === null || typeof kidsPlaying === "boolean") &&
    (time === null || TIMES.includes(time as string)) &&
    Array.isArray(categories) && categories.length <= 100 &&
    categories.every((c) => isText(c, 100)) &&
    typeof includeExpansions === "boolean",
    "Invalid filters"
  );
  return { players, kidsPlaying, time, categories, includeExpansions };
}
