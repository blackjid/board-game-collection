// The game picker's data, filtering and dealing, shared by every picker screen.

import type { PlayerCounts } from "./player-count";

export interface PickGame {
  id: string;
  name: string;
  yearPublished: number | null;
  image: string | null;
  description: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  rating: number | null;
  minAge: number | null;
  isExpansion: boolean;
  categories: string[];
  mechanics: string[];
  /** BGG complexity, 1 to 5 */
  weight?: number | null;
  playerCounts?: PlayerCounts | null;
  /** Null: never played. Absent: no history to go by (it is private) */
  lastPlayed?: string | null;
  /** Why the game is favoured, shown on its card */
  reasons?: string[];
  /** False for a game only other lists have; a list's own picker leaves it out */
  owned?: boolean;
}

/** "Up to this many minutes" choices */
export const TIME_LIMITS = [30, 60, 90, 120];

export const timeLabel = (minutes: number) => `Up to ${minutes} min`;

/** BGG weight bands: from `min`, below `max` */
export const WEIGHTS = {
  light: { min: 0, max: 2, label: "Light", sublabel: "Easy to teach" },
  medium: { min: 2, max: 3, label: "Medium", sublabel: "Some rules to learn" },
  heavy: { min: 3, max: Infinity, label: "Heavy", sublabel: "A real brain burner" },
};

export type Weight = keyof typeof WEIGHTS;

export interface Filters {
  players: number | null;
  /** Only games that are at their best with `players` */
  bestOnly: boolean;
  kidsPlaying: boolean | null;
  /** Minutes available */
  time: number | null;
  weight: Weight | null;
  categories: string[];
  includeExpansions: boolean;
}

export const NO_FILTERS: Filters = {
  players: null,
  bestOnly: false,
  kidsPlaying: null,
  time: null,
  weight: null,
  categories: [],
  includeExpansions: false,
};

/** The last player option means "this many or more" */
export const MANY_PLAYERS = 7;
export const PLAYER_OPTIONS = [1, 2, 3, 4, 5, 6, MANY_PLAYERS];

export const playersLabel = (players: number) =>
  players === MANY_PLAYERS ? `${players}+` : String(players);

/** Cards dealt at most */
export const DECK_SIZE = 20;
/** "Must play" votes a player has in a group session */
export const MUST_PLAY_LIMIT = 2;
/** A game not played for this long is favoured again */
const STALE_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * How well a game suits the player count, by BGG's poll: 2 best, 1 recommended,
 * 0 unknown, -1 neither.
 */
export function playerFit(game: Pick<PickGame, "playerCounts">, players: number | null): number {
  const counts = game.playerCounts;
  if (!players || !counts) return 0;
  const has = (labels: string[]) =>
    labels.some((label) => {
      const n = parseInt(label, 10);
      const orMore = label.endsWith("+");
      if (players === MANY_PLAYERS) return orMore || n >= players;
      return orMore ? players >= n : players === n;
    });
  if (has(counts.best)) return 2;
  return has(counts.recommended) ? 1 : -1;
}

/** Minutes a game may take; 0 if unknown */
const duration = (game: PickGame) => game.maxPlaytime || game.minPlaytime || 0;

export function filterGames<G extends PickGame>(games: G[], filters: Filters): G[] {
  const { players, bestOnly, kidsPlaying, time, weight, categories, includeExpansions } = filters;
  return games.filter((game) => {
    if (players !== null) {
      // "7+" only needs the game to reach 7; a minimum above 7 is fine
      if (players > (game.maxPlayers || 99)) return false;
      if (players !== MANY_PLAYERS && players < (game.minPlayers || 1)) return false;
      if (bestOnly && playerFit(game, players) !== 2) return false;
    }
    if (kidsPlaying === true && (game.minAge || 0) > 10) return false;
    // Unknown times and weights stay in; buildDeck ranks them lower
    if (time !== null && duration(game) > time) return false;
    if (weight !== null && game.weight) {
      const { min, max } = WEIGHTS[weight];
      if (game.weight < min || game.weight >= max) return false;
    }
    if (categories.length > 0) {
      const own = game.categories.map((c) => c.toLowerCase());
      if (!categories.some((cat) => own.some((c) => c.includes(cat.toLowerCase())))) return false;
    }
    return includeExpansions || !game.isExpansion;
  });
}

const isStale = (lastPlayed: string, now: number) => now - Date.parse(lastPlayed) > STALE_MS;

export function pickReasons(game: PickGame, players: number | null, now = Date.now()): string[] {
  const reasons: string[] = [];
  if (players && playerFit(game, players) === 2) reasons.push(`Best with ${playersLabel(players)}`);
  if (game.lastPlayed === null) reasons.push("No plays logged");
  else if (game.lastPlayed && isStale(game.lastPlayed, now)) reasons.push("Not played lately");
  return reasons;
}

/**
 * Coarse order of a deck, lowest first: an unknown time goes last when time
 * matters, then the best player fit leads.
 */
export function deckRank(game: PickGame, filters: Partial<Filters>): number {
  const unknownTime = filters.time && !duration(game) ? 10 : 0;
  return unknownTime - playerFit(game, filters.players ?? null);
}

const FIT_ODDS: Record<number, number> = { 2: 4, 1: 2, 0: 1, [-1]: 0.5 };

/**
 * The cards to deal: at most DECK_SIZE of the matching games, drawn at random
 * with better odds for a good player fit and for games not played (lately).
 */
export function buildDeck<G extends PickGame>(
  games: G[],
  filters: Filters,
  { random = Math.random, now = Date.now() } = {}
): { deck: G[]; matched: number } {
  const matches = filterGames(games, filters);
  const drawn = matches.map((game) => {
    let odds = FIT_ODDS[playerFit(game, filters.players)];
    if (game.lastPlayed === null) odds *= 3;
    else if (game.lastPlayed && isStale(game.lastPlayed, now)) odds *= 2;
    if (filters.weight && !game.weight) odds *= 0.5;
    if (filters.time && !duration(game)) odds *= 0.25;
    // Weighted sampling without replacement (Efraimidis and Spirakis)
    return { game, key: random() ** (1 / odds) };
  });
  const deck = drawn
    .sort((a, b) => b.key - a.key)
    .slice(0, DECK_SIZE)
    .sort((a, b) => deckRank(a.game, filters) - deckRank(b.game, filters) || b.key - a.key)
    .map(({ game }) => ({ ...game, reasons: pickReasons(game, filters.players, now) }));
  return { deck, matched: matches.length };
}

export function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}
