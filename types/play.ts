// TypeScript interfaces for game play tracking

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
  /** In lists, when another player shares the name: see getPlayerLabels */
  label?: string;
}

export interface GamePlayExpansionUsed {
  id: string;
  name: string;
  thumbnail: string | null;
}

export interface GamePlayData {
  id: string;
  gameId: string;
  loggedById: string | null; // null = logging user was deleted
  playedAt: Date | string;
  location: string | null;
  savedLocationId: string | null;
  duration: number | null; // minutes
  notes: string | null;
  players: GamePlayPlayer[];
  expansionsUsed: GamePlayExpansionUsed[];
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

export interface GamePlayPage {
  items: GamePlayData[];
  nextCursor: string | null;
  total: number; // all matching plays, not just this page
}

export interface GamePlayPlayerInput {
  name: string;
  playerId?: string;
  isWinner?: boolean;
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
  expansionIds?: string[];
}

export interface UpdateGamePlayInput {
  playedAt?: Date | string;
  location?: string;
  savedLocationId?: string | null;
  duration?: number;
  notes?: string;
  players?: GamePlayPlayerInput[];
  expansionIds?: string[];
}
