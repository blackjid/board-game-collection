// ============================================================================
// BGG Client Types
// ============================================================================

import type { PlayerCountPoll } from "../player-count";

/**
 * Game details returned by the BGG API client
 */
export interface BggGameDetails {
  id: string;
  name: string;
  yearPublished: number | null;
  description: string | null;
  image: string | null;
  thumbnail: string | null;
  rating: number | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  minAge: number | null;
  categories: string[];
  mechanics: string[];
  isExpansion: boolean;
  baseGameIds: string[];
  expansionIds: string[];
  // Extended statistics
  numRatings: number | null;
  bggRank: number | null;
  weight: number | null; // Complexity (1-5 scale)
  // Credits
  designers: string[];
  /** Edition box art; empty unless versions were asked for */
  galleryImages: string[];
  /** Community votes on player counts; null when there are none */
  playerCountPoll: PlayerCountPoll | null;
}

export interface GameDetailsOptions {
  /** Total time allowed, waiting for a turn included */
  timeoutMs?: number;
  /** Someone is waiting: go ahead of background requests */
  urgent?: boolean;
  /** Also fetch edition box art (much larger response) */
  versions?: boolean;
}

/**
 * Collection item returned when fetching a user's collection
 */
export interface BggCollectionItem {
  id: string;
  name: string;
  yearPublished: number | null;
  isExpansion: boolean;
}

export interface BggCollection {
  games: BggCollectionItem[];
  /** False when some of the list is missing: nothing may be read as sold */
  complete: boolean;
}

/** An entry of a user's play log. It can stand for several plays */
export interface BggPlay {
  id: string;
  /** YYYY-MM-DD; null when the entry has no day */
  date: string | null;
  /** How many plays it stands for: 1 or more */
  quantity: number;
  minutes: number | null;
  incomplete: boolean;
  location: string | null;
  comments: string | null;
  game: { id: string; name: string; isExpansion: boolean };
  /** Those with a name */
  players: { name: string; score: number | null; isWinner: boolean }[];
}

export interface BggPlayLog {
  plays: BggPlay[];
  /** False when BGG sent fewer entries than it said */
  complete: boolean;
}

/**
 * Search result from BGG
 */
export interface BggSearchHit {
  id: string;
  name: string;
  yearPublished: number | null;
  isExpansion: boolean;
}

/**
 * Hot/trending game item
 */
export interface BggHotItem {
  id: string;
  name: string;
  yearPublished: number | null;
  thumbnail: string | null;
}

/**
 * BGG Client interface - implemented by XmlApi2Client
 */
export interface BggClient {
  /**
   * Get detailed information about a single game
   */
  getGameDetails(gameId: string): Promise<BggGameDetails | null>;

  /**
   * Get detailed information about multiple games
   * Note: XML API v2 limits to 20 games per request, so this may batch internally
   */
  getGamesDetails(gameIds: string[], options?: GameDetailsOptions): Promise<BggGameDetails[]>;

  /**
   * Get a user's owned collection
   */
  getCollection(username: string): Promise<BggCollection>;

  /** Everything a user logged that is public, the latest first */
  getPlays(username: string): Promise<BggPlayLog>;

  /**
   * Every game whose name has all the words, each once, in alphabetical order.
   * lib/bgg-search.ts ranks and pages them
   */
  search(query: string, timeoutMs?: number): Promise<BggSearchHit[]>;

  /**
   * Get hot/trending games
   */
  getHotGames(): Promise<BggHotItem[]>;

  /**
   * Get the client type identifier
   */
  readonly clientType: "xmlapi2";
}

/**
 * Configuration options for the BGG client
 */
export interface BggClientConfig {
  /**
   * Bearer token for XML API v2 authentication
   */
  token?: string;

  /**
   * Gap between request starts in milliseconds (default: 500)
   */
  rateLimitMs?: number;
}
