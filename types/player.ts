// TypeScript interfaces for player management

export interface PlayerData {
  id: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  /** The user who is this player */
  userId: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  // Optional stats
  playCount?: number;
  lastPlayed?: Date | string;
}

export interface CreatePlayerInput {
  displayName: string;
  firstName?: string;
  lastName?: string;
}

export interface UpdatePlayerInput {
  displayName?: string;
  firstName?: string | null; // null clears
  lastName?: string | null;
  userId?: string | null; // null unlinks
}

export interface PlayerSearchResult {
  id: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
}

/** Everyone who played under one name without being a tracked player */
export interface GuestData {
  key: string;
  name: string;
  /** Newest first */
  plays: { rowId: string; playedAt: Date | string; gameName: string; others: string[] }[];
  /** Tracked players of the same name */
  namesakes: { id: string; name: string }[];
}

export interface TrackGuestInput {
  name: string;
  /** An existing player, or null for a new one. Left out: new, unless the name is taken */
  playerId?: string | null;
  /** Only these of the guest's rows; all of them if left out */
  rowIds?: string[];
}
