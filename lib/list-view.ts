/**
 * Search, filters, sorting and grouping of the home and list pages, and their
 * form in the URL. Client-safe and pure.
 *
 * A game whose value for an active filter is unknown does not match; it is
 * counted, so the page can say how many were left out for that reason.
 */
import type { GameListData } from "./game-data";
import { normalizeForSearch } from "./utils";

export const PLAYER_OPTIONS = ["1", "2", "3", "4", "5", "6", "7+"] as const;
export const AGE_OPTIONS = [4, 6, 8, 10, 12, 14] as const;
// The ranges the picker uses
export const TIME_OPTIONS = {
  quick: { label: "Up to 30 min", min: 0, max: 30 },
  medium: { label: "31–60 min", min: 30, max: 60 },
  long: { label: "61–120 min", min: 60, max: 120 },
  epic: { label: "Over 2 hours", min: 120, max: Infinity },
} as const;
// The bands of the weight colours on the cards
export const WEIGHT_OPTIONS = {
  light: { label: "Light (up to 2)", min: 0, max: 2 },
  medium: { label: "Medium (2–3)", min: 2, max: 3 },
  "medium-heavy": { label: "Medium-heavy (3–4)", min: 3, max: 4 },
  heavy: { label: "Heavy (over 4)", min: 4, max: Infinity },
} as const;

/** The band a weight falls in, as one word */
export function weightWord(weight: number | null): string | null {
  if (!weight) return null;
  const band = Object.values(WEIGHT_OPTIONS).find(({ max }) => weight <= max)!;
  return band.label.split(" (")[0];
}

export const SORT_LABELS = {
  default: "List order",
  name: "Name",
  rating: "Rating",
  year: "Year",
  lastPlayed: "Last played",
  plays: "Play count",
  added: "Date added",
  // Table columns only
  players: "Players",
  playtime: "Play time",
  weight: "Weight",
  rank: "BGG rank",
  contributor: "Contributor",
  inCollection: "In collection",
} as const;

export type SortKey = keyof typeof SORT_LABELS;
export type SortDirection = "asc" | "desc";

export interface ListFilters {
  players: (typeof PLAYER_OPTIONS)[number] | null;
  time: keyof typeof TIME_OPTIONS | null;
  weight: keyof typeof WEIGHT_OPTIONS | null;
  /** Age of the youngest player */
  age: number | null;
  category: string | null;
  mechanic: string | null;
  designer: string | null;
  neverPlayed: boolean;
  /** List what was once owned instead: the caller swaps the games shown */
  previous: boolean;
  /** Only games that are lent out */
  lent: boolean;
}

export interface ListView extends ListFilters {
  q: string;
  sort: SortKey;
  dir: SortDirection;
  grouped: boolean;
}

export const NO_FILTERS: ListFilters = {
  players: null,
  time: null,
  weight: null,
  age: null,
  category: null,
  mechanic: null,
  designer: null,
  neverPlayed: false,
  previous: false,
  lent: false,
};

export interface ViewOptions {
  /** Signed in: play data was sent. Without it, the URL can't ask for any */
  canSeePlays: boolean;
  /** An automatic list: the server's order is the list's meaning */
  isAutomatic: boolean;
  /** There are previously owned games to list (home page, signed in) */
  canFilterPrevious?: boolean;
  /** Some listed game is lent out (signed in) */
  canFilterLent?: boolean;
}

export const defaultSort = ({ isAutomatic }: ViewOptions): SortKey =>
  isAutomatic ? "default" : "name";

/** Best, newest and most first */
export const naturalDirection = (sort: SortKey): SortDirection =>
  ["rating", "year", "lastPlayed", "plays", "added"].includes(sort) ? "desc" : "asc";

export function sortAllowed(sort: string, options: ViewOptions): sort is SortKey {
  if (!Object.hasOwn(SORT_LABELS, sort)) return false;
  if (sort === "lastPlayed" || sort === "plays") return options.canSeePlays;
  if (sort === "default") return options.isAutomatic;
  // Automatic lists don't record when a game joined them
  if (sort === "added") return !options.isAutomatic;
  return true;
}

export function parseListView(params: URLSearchParams, options: ViewOptions): ListView {
  const oneOf = <T extends string>(key: string, allowed: readonly T[]): T | null =>
    allowed.find((value) => value === params.get(key)) ?? null;
  const rawSort = params.get("sort") ?? "";
  const sort = sortAllowed(rawSort, options) ? rawSort : defaultSort(options);
  const age = Number(params.get("age"));

  return {
    q: params.get("q") ?? "",
    players: oneOf("players", PLAYER_OPTIONS),
    time: oneOf("time", Object.keys(TIME_OPTIONS) as (keyof typeof TIME_OPTIONS)[]),
    weight: oneOf("weight", Object.keys(WEIGHT_OPTIONS) as (keyof typeof WEIGHT_OPTIONS)[]),
    age: AGE_OPTIONS.find((option) => option === age) ?? null,
    category: params.get("category") || null,
    mechanic: params.get("mechanic") || null,
    designer: params.get("designer") || null,
    neverPlayed: options.canSeePlays && params.get("played") === "never",
    previous: !!options.canFilterPrevious && params.get("owned") === "previous",
    lent: !!options.canFilterLent && params.get("lent") === "1",
    sort,
    dir: oneOf("dir", ["asc", "desc"] as const) ?? naturalDirection(sort),
    grouped: params.get("group") !== "0",
  };
}

/** The query string for a view, keeping parameters that aren't ours (share token) */
export function listViewQuery(
  current: URLSearchParams,
  view: ListView,
  options: ViewOptions
): string {
  const params = new URLSearchParams(current);
  const values: Record<string, string | null> = {
    q: view.q || null,
    players: view.players,
    time: view.time,
    weight: view.weight,
    age: view.age === null ? null : String(view.age),
    category: view.category,
    mechanic: view.mechanic,
    designer: view.designer,
    played: view.neverPlayed ? "never" : null,
    owned: view.previous ? "previous" : null,
    lent: view.lent ? "1" : null,
    sort: view.sort === defaultSort(options) ? null : view.sort,
    dir: view.dir === naturalDirection(view.sort) ? null : view.dir,
    group: view.grouped ? null : "0",
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  const query = params.toString();
  return query && `?${query}`;
}

type Verdict = "yes" | "no" | "unknown";
const verdict = (matches: boolean): Verdict => (matches ? "yes" : "no");

// BGG reports 0 for "not known", so 0 is unknown like null
function inRange(value: number | null, range: { min: number; max: number }): Verdict {
  if (!value) return "unknown";
  return verdict(value > range.min && value <= range.max);
}

function includes(values: string[], wanted: string): Verdict {
  return values.length ? verdict(values.includes(wanted)) : "unknown";
}

function judge(game: GameListData, filters: ListFilters): Verdict[] {
  const results: Verdict[] = [];
  const { players, time, weight, age, category, mechanic, designer } = filters;
  if (players) {
    const { minPlayers: min, maxPlayers: max } = game;
    const count = parseInt(players, 10);
    results.push(
      !min || !max
        ? "unknown"
        : verdict(players.endsWith("+") ? max >= count : min <= count && count <= max)
    );
  }
  if (time) results.push(inRange(game.maxPlaytime || game.minPlaytime, TIME_OPTIONS[time]));
  if (weight) results.push(inRange(game.weight, WEIGHT_OPTIONS[weight]));
  if (age !== null) results.push(game.minAge ? verdict(game.minAge <= age) : "unknown");
  if (category) results.push(includes(game.categories, category));
  if (mechanic) results.push(includes(game.mechanics, mechanic));
  if (designer) results.push(includes(game.designers, designer));
  if (filters.lent) results.push(verdict(!!game.lentTo));
  if (filters.neverPlayed) results.push(verdict(game.playCount === 0));
  return results;
}

/**
 * @returns the matching games, and how many others only missed because a value
 * is unknown
 */
export function filterGames<G extends GameListData>(
  games: G[],
  view: ListFilters & { q: string }
): { matches: G[]; unknown: number } {
  const query = normalizeForSearch(view.q.trim());
  let unknown = 0;
  const matches = games.filter((game) => {
    if (query && !normalizeForSearch(game.name).includes(query)) return false;
    const results = judge(game, view);
    if (results.every((r) => r === "yes")) return true;
    if (!results.includes("no")) unknown++;
    return false;
  });
  return { matches, unknown };
}

const SORT_VALUES: Record<
  Exclude<SortKey, "default">,
  (game: GameListData) => number | string | null | undefined
> = {
  name: (g) => g.name,
  rating: (g) => g.rating,
  year: (g) => g.yearPublished,
  lastPlayed: (g) => g.lastPlayed,
  plays: (g) => g.playCount,
  added: (g) => g.addedAt,
  players: (g) => g.maxPlayers,
  playtime: (g) => g.maxPlaytime,
  weight: (g) => g.weight,
  rank: (g) => g.bggRank,
  contributor: (g) => g.contributor?.displayName ?? "",
  inCollection: (g) => (g.isInPrimaryCollection ? 2 : g.previouslyOwned ? 1 : 0),
};

/** A sorted copy. Unknown values go last in both directions; ties by name */
export function sortGames<G extends GameListData>(
  games: G[],
  sort: SortKey,
  dir: SortDirection
): G[] {
  if (sort === "default") return dir === "asc" ? [...games] : [...games].reverse();
  const value = SORT_VALUES[sort];
  const sign = dir === "asc" ? 1 : -1;
  return [...games].sort((a, b) => {
    const x = value(a) ?? null;
    const y = value(b) ?? null;
    if (x === null || y === null) {
      if (x !== y) return x === null ? 1 : -1;
    } else if (x !== y) {
      const order =
        typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
      if (order) return order * sign;
    }
    return a.name.localeCompare(b.name);
  });
}
