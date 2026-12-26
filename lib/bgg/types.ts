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

/**
 * Search result from BGG
 */
export interface BggSearchResult {
  id: string;
  name: string;
  yearPublished: number | null;
  thumbnail: string | null;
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

  /**
   * Run a BGG call made outside this client in the same request queue
   */
  urgentRequest<T>(task: () => Promise<T>, maxWaitMs: number): Promise<T>;

  /**
   * Search for games by name
   */
  search(query: string, limit?: number): Promise<BggSearchResult[]>;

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
