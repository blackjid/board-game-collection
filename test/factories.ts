/**
 * Typed fixtures shared by tests. Every field has a neutral default (null/empty),
 * so a test only spells out what it cares about.
 */
import type { Collection, CollectionGame, Game } from "@prisma/client";
import type { GameData } from "@/lib/games";
import type { QueueStatus, ScrapeJob } from "@/lib/scrape-queue";

/** A Game row as Prisma returns it */
export function dbGame(overrides: Partial<Game> = {}): Game {
  return {
    id: "1",
    name: "Test Game",
    yearPublished: null,
    lastScraped: null,
    image: null,
    thumbnail: null,
    description: null,
    minPlayers: null,
    maxPlayers: null,
    minPlaytime: null,
    maxPlaytime: null,
    rating: null,
    minAge: null,
    categories: null,
    mechanics: null,
    isExpansion: false,
    numRatings: null,
    bggRank: null,
    weight: null,
    designers: null,
    playerCountPoll: null,
    availableImages: null,
    selectedThumbnail: null,
    componentImages: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

/** A game as lib/games hands it to components */
export function gameData(overrides: Partial<GameData> = {}): GameData {
  return {
    id: "1",
    name: "Test Game",
    yearPublished: null,
    image: null,
    thumbnail: null,
    selectedThumbnail: null,
    description: null,
    minPlayers: null,
    maxPlayers: null,
    playerCounts: null,
    minPlaytime: null,
    maxPlaytime: null,
    rating: null,
    minAge: null,
    categories: [],
    mechanics: [],
    isExpansion: false,
    availableImages: [],
    componentImages: [],
    lastScraped: null,
    numRatings: null,
    bggRank: null,
    weight: null,
    designers: [],
    expandsGames: [],
    requiredGames: [],
    expansions: [],
    requiredBy: [],
    ...overrides,
  };
}

export function dbCollection(overrides: Partial<Collection> = {}): Collection {
  return {
    id: "collection-1",
    name: "Test Collection",
    slug: null,
    description: null,
    type: "manual",
    isPrimary: false,
    isPublic: false,
    shareToken: null,
    isLocked: false,
    isWishlist: false,
    playerPiece: "meeple",
    bggUsername: null,
    syncSchedule: "manual",
    autoScrapeNewGames: false,
    lastSyncedAt: null,
    lastAttemptAt: null,
    nextAttemptAt: null,
    syncFailureCount: 0,
    autoRuleType: null,
    autoRuleConfig: null,
    heldRemovals: null,
    tracksRemovals: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

export function dbCollectionGame(overrides: Partial<CollectionGame> = {}): CollectionGame {
  return {
    id: "cg-1",
    collectionId: "collection-1",
    gameId: "1",
    addedBy: "manual",
    addedAt: new Date(),
    removedAt: null,
    acquisitionDate: null,
    notes: null,
    contributorId: null,
    ...overrides,
  };
}

export function scrapeJob(overrides: Partial<ScrapeJob> = {}): ScrapeJob {
  return {
    id: "job-1",
    gameId: "1",
    gameName: "Test Game",
    status: "pending",
    createdAt: new Date(),
    retryCount: 0,
    maxRetries: 3,
    ...overrides,
  };
}

export function queueStatus(overrides: Partial<QueueStatus> = {}): QueueStatus {
  return {
    isProcessing: false,
    isStopping: false,
    currentJob: null,
    pendingCount: 0,
    completedCount: 0,
    failedCount: 0,
    cancelledCount: 0,
    recentJobs: [],
    currentBatch: null,
    ...overrides,
  };
}

/** What the plays page needs besides its plays, empty */
export const playsPageProps = {
  summary: { days: {}, winners: [], leaders: {} },
  filterOptions: { games: [], players: [] },
};
