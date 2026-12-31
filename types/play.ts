// TypeScript interfaces for game play tracking
import type { PlayOutcome } from "@/lib/play-result";

// ============================================================================
// Saved Location Types
// ============================================================================

export interface SavedLocationData {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  createdAt: Date | string;
  updatedAt: Date | string;
  /** Only in lists */
  playCount?: number;
}

export interface CreateSavedLocationInput {
  name: string;
  latitude: number;
  longitude: number;
}

// ============================================================================
// Game Play Types
// ============================================================================

export interface GamePlayPlayer {
  id: string;
  name: string;
  playerId?: string | null;
  isWinner: boolean;
  score: number | null;
  team: string | null; // only in team plays
  /** In lists, when another player shares the name: see getPlayerLabels */
  label?: string;
  /** In lists, for tracked players: see playerColor */
  color?: number;
}

export interface GamePlayExpansionUsed {
  id: string;
  name: string;
  thumbnail: string | null;
}

export type PlayMilestone = "first" | "best";

export interface GamePlayData {
  id: string;
  gameId: string;
  loggedById: string | null; // null = logging user was deleted
  playedAt: Date | string;
  location: string | null;
  savedLocationId: string | null;
  duration: number | null; // minutes
  notes: string | null;
  outcome: PlayOutcome;
  players: GamePlayPlayer[];
  expansionsUsed: GamePlayExpansionUsed[];
  /** In lists: what is special about this play of its game */
  milestones?: PlayMilestone[];
  // Optional related data for GET responses
  game?: {
    id: string;
    name: string;
    thumbnail: string | null;
  };
  loggedBy?: {
    id: string;
    name: string | null;
  };
  // List responses carry only id and name (no coordinates)
  savedLocation?:
    | (Pick<SavedLocationData, "id" | "name"> & Partial<SavedLocationData>)
    | null;
}

// ============================================================================
// Log Play prefill (signed-in users only: it names tracked players)
// ============================================================================

export interface PlayerChoice {
  playerId: string;
  name: string;
  label: string;
  plays: number;
}

export interface PrefillPlayer {
  name: string;
  playerId: string | null;
  isGuest: boolean;
  /** Tells apart players who share a display name */
  label?: string;
  /** The player the signed-in user is linked to */
  isYou?: boolean;
  /** The name could be any of these: the user has to say which */
  choices?: PlayerChoice[];
}

export interface PlayPrefill {
  players: PrefillPlayer[];
  expansions: GamePlayExpansionUsed[];
  location: string;
  savedLocationId: string | null;
}

export interface PlayDefaults {
  recentPlayers: PrefillPlayer[];
  lastGroup: PrefillPlayer[];
  lastLocation: { location: string; savedLocationId: string | null } | null;
  sessionPlayers: PrefillPlayer[];
  /** Games already logged from the session */
  loggedGameIds: string[];
}

export interface GamePlayPage {
  items: GamePlayData[];
  nextCursor: string | null;
  total: number; // all matching plays, not just this page
}

/** About all matching plays, not only the loaded pages */
export interface PlaySummary {
  /** By day ("2026-12-27"), with the game of its latest play */
  days: Record<string, { count: number; game: NonNullable<GamePlayData["game"]> }>;
  /** Tracked players who won, by name. `color` stays with the player */
  winners: { id: string; name: string; wins: number; color: number }[];
  /** By month ("2026-12"): who alone won most, co-op aside */
  leaders: Record<string, { name: string; wins: number }>;
}

export interface PlayFilterOptions {
  games: { id: string; name: string }[];
  players: { id: string; name: string }[];
}

export interface GamePlayPlayerInput {
  name: string;
  playerId?: string;
  isWinner?: boolean;
  /** `undefined` on an edit keeps the stored value; `null` clears it */
  score?: number | null;
  team?: string | null;
  /** Without a playerId: link the player of this name, creating it if needed */
  track?: boolean;
}

export interface CreateGamePlayInput {
  gameId: string;
  playedAt?: Date | string;
  location?: string;
  savedLocationId?: string;
  duration?: number;
  notes?: string;
  players: GamePlayPlayerInput[];
  outcome?: PlayOutcome;
  expansionIds?: string[];
  /** The group pick session this play came from; a game is logged once per session */
  sessionCode?: string;
  /** Made by the device: sending the same play again does not log it twice */
  clientId?: string;
  /** Who the device thinks is signed in. Anybody else must not log the play */
  loggedBy?: string;
}

export interface UpdateGamePlayInput {
  playedAt?: Date | string;
  location?: string;
  savedLocationId?: string | null;
  duration?: number;
  notes?: string;
  players?: GamePlayPlayerInput[];
  outcome?: PlayOutcome;
  expansionIds?: string[];
}
