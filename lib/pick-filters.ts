import { check, isObject, isText } from "./api-route";
import { TIME_LIMITS, WEIGHTS } from "./picker";

/**
 * The filters to store with a pick session: known keys only, so a guest can't
 * fill the database through them.
 */
export function cleanFilters(filters: unknown) {
  check(isObject(filters), "filters is required");
  const { players = null, kidsPlaying = null, time = null, categories = [] } = filters;
  const { includeExpansions = false, bestOnly = false, weight = null } = filters;

  check(
    (players === null ||
      (Number.isInteger(players) && (players as number) >= 0 && (players as number) <= 1000)) &&
    (kidsPlaying === null || typeof kidsPlaying === "boolean") &&
    typeof bestOnly === "boolean" &&
    (time === null || TIME_LIMITS.includes(time as number)) &&
    (weight === null || Object.keys(WEIGHTS).includes(weight as string)) &&
    Array.isArray(categories) && categories.length <= 100 &&
    categories.every((c) => isText(c, 100)) &&
    typeof includeExpansions === "boolean",
    "Invalid filters. Reload the page and try again."
  );
  return { players, bestOnly, kidsPlaying, time, weight, categories, includeExpansions };
}
