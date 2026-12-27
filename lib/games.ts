import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { chunk } from "./chunk";
import { playerCounts } from "./player-count";
import { NOT_PREVIOUSLY_OWNED, OWNED } from "./ownership";
import type { Collection, CollectionGame, Game } from "@prisma/client";
import type { Visibility } from "./visibility";
import type { GameData } from "./game-data";

// Client components import these from "./game-data": this module reaches Prisma
export type { GameData, GameGroup, GameListData, GameRelationshipRef } from "./game-data";
export { getDisplayImage, getExpansionCount, groupGamesByBaseGame } from "./game-data";

// ============================================================================
// Prisma Result Types (for callback type annotations)
// ============================================================================

type CollectionGameWithGame = CollectionGame & {
  game: Game;
  contributor?: { id: string; displayName: string } | null;
};

type CollectionGameWithCollection = CollectionGame & {
  collection: Pick<Collection, "id" | "name" | "type">;
};

type CollectionGameWithGamePreview = CollectionGame & {
  game: Pick<Game, "selectedThumbnail" | "thumbnail" | "image">;
};

function parseJsonArray(json: string | null): string[] {
  if (!json) return [];
  try {
    return JSON.parse(json);
  } catch {
    return [];
  }
}

function transformGame(game: Awaited<ReturnType<typeof prisma.game.findFirst>>): GameData | null {
  if (!game) return null;

  return {
    id: game.id,
    name: game.name,
    yearPublished: game.yearPublished,
    image: game.image,
    thumbnail: game.thumbnail,
    selectedThumbnail: game.selectedThumbnail,
    description: game.description,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    playerCounts: playerCounts(game.playerCountPoll),
    minPlaytime: game.minPlaytime,
    maxPlaytime: game.maxPlaytime,
    rating: game.rating,
    minAge: game.minAge,
    categories: parseJsonArray(game.categories),
    mechanics: parseJsonArray(game.mechanics),
    isExpansion: game.isExpansion,
    availableImages: parseJsonArray(game.availableImages),
    componentImages: parseJsonArray(game.componentImages),
    lastScraped: game.lastScraped?.toISOString() ?? null,
    // Extended BGG statistics
    numRatings: game.numRatings,
    bggRank: game.bggRank,
    weight: game.weight,
    designers: parseJsonArray(game.designers),
    // Relationships are populated separately when needed
    expandsGames: [],
    requiredGames: [],
    expansions: [],
    requiredBy: [],
  };
}

// ============================================================================
// Relationship Population Helpers
// ============================================================================

/**
 * Populate relationships for a list of games
 * This is more efficient than fetching relationships for each game individually
 */
async function populateGameRelationships(
  games: GameData[],
  visibility: Visibility | null
): Promise<void> {
  if (games.length === 0) return;

  const gameIds = games.map((g) => g.id);
  const gameMap = new Map(games.map((g) => [g.id, g]));

  // Fetch all "expands" relationships where these games are the "from" side
  // In chunks: with a second condition, a long `in` exceeds SQLite's limit
  const allExpandsRelations = (
    await Promise.all(
      chunk(gameIds).map((ids) =>
        prisma.gameRelationship.findMany({
          where: {
            fromGameId: { in: ids },
            type: "expands",
          },
          include: {
            toGame: {
              select: {
                id: true,
                name: true,
                thumbnail: true,
                selectedThumbnail: true,
                image: true,
              },
            },
          },
        })
      )
    )
  ).flat();

  // Anonymous viewers never learn of games they cannot see, or that were sold.
  // Signed-in ones get them all, marked as not in the collection
  const expandsRelations = visibility
    ? allExpandsRelations.filter((r) => visibility.ownedIds.has(r.toGameId))
    : allExpandsRelations;

  // Check which related games are in any collection
  const relatedGameIds = new Set<string>();
  expandsRelations.forEach((r) => relatedGameIds.add(r.toGameId));

  const gamesInCollections = new Set<string>(visibility?.ownedIds);
  if (!visibility && relatedGameIds.size > 0) {
    const memberships = await prisma.collectionGame.findMany({
      where: { gameId: { in: Array.from(relatedGameIds) }, ...OWNED },
      select: { gameId: true },
      distinct: ["gameId"],
    });
    memberships.forEach((m) => gamesInCollections.add(m.gameId));
  }

  // Populate the expandsGames for each game
  for (const relation of expandsRelations) {
    const game = gameMap.get(relation.fromGameId);
    if (game) {
      game.expandsGames.push({
        id: relation.toGame.id,
        name: relation.toGame.name,
        thumbnail:
          relation.toGame.selectedThumbnail ||
          relation.toGame.thumbnail ||
          relation.toGame.image,
        inCollection: gamesInCollections.has(relation.toGame.id),
      });
    }
  }

  // Sort expandsGames by name for each game
  for (const game of games) {
    game.expandsGames.sort((a, b) => a.name.localeCompare(b.name));
  }
}

// ============================================================================
// Game Queries
// ============================================================================

/**
 * The set the home page lists: scraped games of the primary collection. The
 * home header and sidebar count the same set. Null without a primary collection.
 */
export async function homeGamesWhere(): Promise<Prisma.CollectionGameWhereInput | null> {
  const primary = await prisma.collection.findFirst({
    where: { isPrimary: true },
    select: { id: true },
  });
  return primary && { collectionId: primary.id, ...OWNED, game: { lastScraped: { not: null } } };
}

/**
 * Get games from the primary collection (default view)
 * This replaces the old `isVisible: true` query
 */
export async function getActiveGames(
  visibility: Visibility | null = null
): Promise<GameData[]> {
  const where = await homeGamesWhere();
  if (!where) {
    return [];
  }

  // Get all games in the primary collection that have been scraped
  const collectionGames = await prisma.collectionGame.findMany({
    include: {
      game: true,
      collection: {
        select: { id: true, name: true, type: true },
      },
    },
    where,
  });

  // Group by game ID to deduplicate and collect collection memberships
  const gameMap = new Map<string, GameData>();

  for (const cg of collectionGames) {
    const gameId = cg.game.id;

    if (!gameMap.has(gameId)) {
      const gameData = transformGame(cg.game);
      if (gameData) {
        gameData.collections = [];
        gameData.addedAt = cg.addedAt?.toISOString();
        gameMap.set(gameId, gameData);
      }
    }

    const gameData = gameMap.get(gameId);
    if (gameData && gameData.collections) {
      gameData.collections.push({
        id: cg.collection.id,
        name: cg.collection.name,
        type: cg.collection.type,
      });
    }
  }

  // Convert to array and sort by name
  const result = Array.from(gameMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  // Populate relationships for grouping
  await populateGameRelationships(result, visibility);

  return result;
}

/**
 * What the home page's "Previously owned" filter lists. For signed-in viewers
 * only: anonymous ones are not told what was once owned.
 */
export async function getPreviouslyOwnedGames(): Promise<GameData[]> {
  const links = await prisma.collectionGame.findMany({
    where: {
      collection: { isPrimary: true },
      removedAt: { not: null },
      game: { lastScraped: { not: null } },
    },
    include: { game: true, collection: { select: { id: true, name: true, type: true } } },
    orderBy: { game: { name: "asc" } },
  });
  const games = links.map((link) => ({
    ...transformGame(link.game)!,
    collections: [link.collection],
    addedAt: link.addedAt.toISOString(),
    previouslyOwned: true,
  }));
  await populateGameRelationships(games, null);
  return games;
}

/**
 * @param visibility restricts what an anonymous viewer learns (null = no limit)
 */
export async function getGameById(
  id: string,
  visibility: Visibility | null = null
): Promise<GameData | null> {
  const game = await prisma.game.findUnique({
    where: { id },
    include: {
      collections: {
        include: {
          collection: {
            select: { id: true, name: true, type: true },
          },
        },
      },
      // Get relationships where this game is the "from" side
      relationshipsFrom: {
        include: {
          toGame: {
            select: {
              id: true,
              name: true,
              thumbnail: true,
              selectedThumbnail: true,
              image: true,
            },
          },
        },
      },
      // Get relationships where this game is the "to" side
      relationshipsTo: {
        include: {
          fromGame: {
            select: {
              id: true,
              name: true,
              thumbnail: true,
              selectedThumbnail: true,
              image: true,
              lastScraped: true,
            },
          },
        },
      },
    },
  });

  if (!game || (visibility && !visibility.gameIds.has(id))) return null;

  if (visibility) {
    game.relationshipsFrom = game.relationshipsFrom.filter((r) =>
      visibility.ownedIds.has(r.toGameId)
    );
    game.relationshipsTo = game.relationshipsTo.filter((r) =>
      visibility.ownedIds.has(r.fromGameId)
    );
  }

  const gameData = transformGame(game);
  if (gameData) {
    const memberOf = game.collections.filter(
      (cg) => !cg.removedAt && (!visibility || visibility.collectionIds.has(cg.collection.id))
    );
    gameData.collections = memberOf.map((cg: CollectionGameWithCollection) => ({
      id: cg.collection.id,
      name: cg.collection.name,
      type: cg.collection.type,
    }));

    // Get all related game IDs to check collection membership in one query
    const relatedGameIds = new Set<string>();
    game.relationshipsFrom.forEach((r) => relatedGameIds.add(r.toGameId));
    game.relationshipsTo.forEach((r) => relatedGameIds.add(r.fromGameId));

    // Check which related games are in any collection
    const gamesInCollections = new Set<string>(visibility?.ownedIds);
    if (!visibility && relatedGameIds.size > 0) {
      const memberships = await prisma.collectionGame.findMany({
        where: { gameId: { in: Array.from(relatedGameIds) }, ...OWNED },
        select: { gameId: true },
        distinct: ["gameId"],
      });
      memberships.forEach((m) => gamesInCollections.add(m.gameId));
    }

    // Process "expands" relationships (this game expands those base games)
    gameData.expandsGames = game.relationshipsFrom
      .filter((r) => r.type === "expands")
      .map((r) => ({
        id: r.toGame.id,
        name: r.toGame.name,
        thumbnail: r.toGame.selectedThumbnail || r.toGame.thumbnail || r.toGame.image,
        inCollection: gamesInCollections.has(r.toGame.id),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    // Process "requires" relationships (this game requires those games)
    gameData.requiredGames = game.relationshipsFrom
      .filter((r) => r.type === "requires")
      .map((r) => ({
        id: r.toGame.id,
        name: r.toGame.name,
        thumbnail: r.toGame.selectedThumbnail || r.toGame.thumbnail || r.toGame.image,
        inCollection: gamesInCollections.has(r.toGame.id),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    // Process expansions (games that expand this one) - only scraped ones
    gameData.expansions = game.relationshipsTo
      .filter((r) => r.type === "expands" && r.fromGame.lastScraped !== null)
      .map((r) => ({
        id: r.fromGame.id,
        name: r.fromGame.name,
        thumbnail: r.fromGame.selectedThumbnail || r.fromGame.thumbnail || r.fromGame.image,
        inCollection: gamesInCollections.has(r.fromGame.id),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    // Process "requiredBy" relationships (games that require this one) - only scraped ones
    gameData.requiredBy = game.relationshipsTo
      .filter((r) => r.type === "requires" && r.fromGame.lastScraped !== null)
      .map((r) => ({
        id: r.fromGame.id,
        name: r.fromGame.name,
        thumbnail: r.fromGame.selectedThumbnail || r.fromGame.thumbnail || r.fromGame.image,
        inCollection: gamesInCollections.has(r.fromGame.id),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  return gameData;
}

export async function getGameCount(
  visibility: Visibility | null = null
): Promise<{ total: number; active: number }> {
  // Total: all games in the database
  const total = await prisma.game.count();

  // Active: the games the home page lists
  const where = await homeGamesWhere();
  const activeGames = where
    ? await prisma.collectionGame.findMany({
        where: { ...where, ...(visibility && { gameId: { in: [...visibility.gameIds] } }) },
        select: { gameId: true },
        distinct: ["gameId"],
      })
    : [];

  return { total, active: activeGames.length };
}

// ============================================================================
// Automatic Collection Rule Engine
// ============================================================================

interface AutoRuleConfig {
  limit?: number;
}

function parseAutoRuleConfig(config: string | null): AutoRuleConfig {
  if (!config) return {};
  try {
    return JSON.parse(config);
  } catch {
    return {};
  }
}

/**
 * Get games for an automatic collection based on its rule type
 * Automatic collections compute their games dynamically rather than storing them
 */
export async function getAutomaticCollectionGames(
  autoRuleType: string,
  autoRuleConfig: string | null
): Promise<GameData[]> {
  const config = parseAutoRuleConfig(autoRuleConfig);

  switch (autoRuleType) {
    case "top_played":
      return getTopPlayedGames(config.limit ?? 10);
    default:
      console.warn(`Unknown automatic rule type: ${autoRuleType}`);
      return [];
  }
}

/**
 * Get count of games for an automatic collection (for preview without loading all games)
 */
export async function getAutomaticCollectionGameCount(
  autoRuleType: string,
  autoRuleConfig: string | null
): Promise<number> {
  const config = parseAutoRuleConfig(autoRuleConfig);

  switch (autoRuleType) {
    case "top_played": {
      // Count distinct games that have at least one play
      const count = await prisma.gamePlay.groupBy({
        by: ["gameId"],
        where: { game: NOT_PREVIOUSLY_OWNED },
        _count: { gameId: true },
      });
      // Return the lesser of actual games with plays or the configured limit
      return Math.min(count.length, config.limit ?? 10);
    }
    default:
      return 0;
  }
}

/**
 * Get preview images for an automatic collection
 */
export async function getAutomaticCollectionPreviewImages(
  autoRuleType: string,
  autoRuleConfig: string | null
): Promise<string[]> {
  // Get first 4 games for preview
  const games = await getAutomaticCollectionGames(autoRuleType, autoRuleConfig);
  return games
    .slice(0, 4)
    .map((g) => g.selectedThumbnail || g.thumbnail || g.image)
    .filter((img): img is string => img !== null);
}

/**
 * Rule: top_played
 * Returns the most played games based on GamePlay count
 */
async function getTopPlayedGames(limit: number): Promise<GameData[]> {
  // Group plays by gameId and count, ordered by count descending
  const topPlayed = await prisma.gamePlay.groupBy({
    by: ["gameId"],
    where: { game: NOT_PREVIOUSLY_OWNED },
    _count: { gameId: true },
    orderBy: { _count: { gameId: "desc" } },
    take: limit,
  });

  if (topPlayed.length === 0) {
    return [];
  }

  // Get the full game data for these games
  const gameIds = topPlayed.map((p) => p.gameId);
  const games = await prisma.game.findMany({
    where: {
      id: { in: gameIds },
      lastScraped: { not: null }, // Only include scraped games
    },
  });

  // Create a map for quick lookup and maintain play count order
  const gameMap = new Map(games.map((g) => [g.id, g]));

  // Return games in order of play count (most played first)
  return topPlayed
    .map((p) => {
      const game = gameMap.get(p.gameId);
      return game ? transformGame(game) : null;
    })
    .filter((g): g is GameData => g !== null);
}

// ============================================================================
// Collection Types
// ============================================================================

export interface CollectionSummary {
  id: string;
  name: string;
  slug: string | null;
  description: string | null;
  type: string; // "bgg_sync" | "manual" | "automatic"
  isPrimary: boolean;
  isPublic: boolean;
  shareToken: string | null;
  bggUsername: string | null;
  lastSyncedAt: Date | null;
  syncSchedule: string;
  autoScrapeNewGames: boolean;
  autoRuleType?: string | null; // For automatic collections: "top_played", etc.
  gameCount: number;
  previewImages: string[];
}

/** The collection fields the sidebar needs */
export type SidebarCollection = Pick<
  CollectionSummary,
  | "id"
  | "name"
  | "slug"
  | "description"
  | "type"
  | "isPrimary"
  | "isPublic"
  | "shareToken"
  | "autoRuleType"
  | "gameCount"
>;

export interface CollectionWithGames extends CollectionSummary {
  games: GameData[];
}

// ============================================================================
// Collection Settings (Legacy compatibility)
// ============================================================================

export interface CollectionSettings {
  collectionName: string | null;
  bggUsername: string | null;
}

/**
 * Get collection settings from the primary collection
 * This provides backward compatibility with code expecting the old Settings model
 */
export async function getCollectionSettings(): Promise<CollectionSettings> {
  const primaryCollection = await prisma.collection.findFirst({
    where: { isPrimary: true },
  });

  return {
    collectionName: primaryCollection?.name || null,
    bggUsername: primaryCollection?.bggUsername || null,
  };
}

export interface LastSyncInfo {
  syncedAt: Date | null;
  gamesFound: number;
}

export async function getLastSyncInfo(): Promise<LastSyncInfo> {
  const lastSync = await prisma.syncLog.findFirst({
    where: { status: "success" },
    orderBy: { syncedAt: "desc" },
  });

  return {
    syncedAt: lastSync?.syncedAt || null,
    gamesFound: lastSync?.gamesFound || 0,
  };
}

// ============================================================================
// Collection Queries
// ============================================================================

/**
 * Get the primary collection (main BGG-synced collection)
 */
export async function getPrimaryCollection(): Promise<CollectionSummary | null> {
  const collection = await prisma.collection.findFirst({
    where: { isPrimary: true },
    include: {
      games: {
        include: {
          game: {
            select: {
              selectedThumbnail: true,
              thumbnail: true,
              image: true,
            },
          },
        },
        where: OWNED,
        orderBy: { addedAt: "desc" },
        take: 4,
      },
      _count: {
        select: { games: { where: OWNED } },
      },
    },
  });

  if (!collection) return null;

  return {
    id: collection.id,
    name: collection.name,
    slug: collection.slug,
    description: collection.description,
    type: collection.type,
    isPrimary: collection.isPrimary,
    isPublic: collection.isPublic,
    shareToken: collection.shareToken,
    bggUsername: collection.bggUsername,
    lastSyncedAt: collection.lastSyncedAt,
    syncSchedule: collection.syncSchedule,
    autoScrapeNewGames: collection.autoScrapeNewGames,
    autoRuleType: collection.autoRuleType,
    gameCount: collection._count.games,
    previewImages: collection.games
      .map((cg: CollectionGameWithGamePreview) => cg.game.selectedThumbnail || cg.game.thumbnail || cg.game.image)
      .filter((img: string | null): img is string => img !== null),
  };
}

/**
 * Get all collections with their game counts and preview images
 */
export async function getCollections(): Promise<CollectionSummary[]> {
  const collections = await prisma.collection.findMany({
    include: {
      games: {
        include: {
          game: {
            select: {
              selectedThumbnail: true,
              thumbnail: true,
              image: true,
            },
          },
        },
        where: OWNED,
        orderBy: { addedAt: "desc" },
        take: 4,
      },
      _count: {
        select: { games: { where: OWNED } },
      },
    },
    orderBy: [
      { isPrimary: "desc" }, // Primary collection first
      { type: "asc" }, // Group by type (automatic lists together)
      { updatedAt: "desc" },
    ],
  });

  // Process collections, handling automatic ones specially
  const results: CollectionSummary[] = [];

  for (const collection of collections) {
    // Handle automatic collections - compute game count and previews dynamically
    if (collection.type === "automatic" && collection.autoRuleType) {
      const [gameCount, previewImages] = await Promise.all([
        getAutomaticCollectionGameCount(collection.autoRuleType, collection.autoRuleConfig),
        getAutomaticCollectionPreviewImages(collection.autoRuleType, collection.autoRuleConfig),
      ]);

      results.push({
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        description: collection.description,
        type: collection.type,
        isPrimary: collection.isPrimary,
        isPublic: collection.isPublic,
        shareToken: collection.shareToken,
        bggUsername: collection.bggUsername,
        lastSyncedAt: collection.lastSyncedAt,
        syncSchedule: collection.syncSchedule,
        autoScrapeNewGames: collection.autoScrapeNewGames,
        autoRuleType: collection.autoRuleType,
        gameCount,
        previewImages,
      });
    } else {
      // Regular collections (bgg_sync, manual)
      results.push({
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        description: collection.description,
        type: collection.type,
        isPrimary: collection.isPrimary,
        isPublic: collection.isPublic,
        shareToken: collection.shareToken,
        bggUsername: collection.bggUsername,
        lastSyncedAt: collection.lastSyncedAt,
        syncSchedule: collection.syncSchedule,
        autoScrapeNewGames: collection.autoScrapeNewGames,
        autoRuleType: collection.autoRuleType,
        gameCount: collection._count.games,
        previewImages: collection.games
          .map((cg: CollectionGameWithGamePreview) => cg.game.selectedThumbnail || cg.game.thumbnail || cg.game.image)
          .filter((img: string | null): img is string => img !== null),
      });
    }
  }

  return results;
}

/**
 * Get manual lists only (for "Add to List" dropdown)
 * Returns a simplified list structure with just id, name, and game IDs
 */
export interface ManualListSummary {
  id: string;
  name: string;
  gameIds: string[];
}

export async function getManualLists(): Promise<ManualListSummary[]> {
  const collections = await prisma.collection.findMany({
    where: {
      type: "manual",
      isPrimary: false,
    },
    include: {
      games: {
        where: OWNED,
        select: { gameId: true },
      },
    },
    orderBy: { name: "asc" },
  });

  return collections.map((collection) => ({
    id: collection.id,
    name: collection.name,
    gameIds: collection.games.map((cg) => cg.gameId),
  }));
}

/**
 * Get a specific collection with all its games
 */
export async function getCollectionWithGames(
  collectionId: string,
  visibility: Visibility | null = null
): Promise<CollectionWithGames | null> {
  const collection = await prisma.collection.findUnique({
    where: { id: collectionId },
    include: {
      games: {
        include: {
          game: true,
          contributor: true,
        },
        where: OWNED,
        orderBy: { addedAt: "desc" },
      },
      _count: {
        select: { games: { where: OWNED } },
      },
    },
  });

  if (!collection) return null;

  // Find the primary collection once (for efficiency)
  const primaryCollection = await prisma.collection.findFirst({
    where: { isPrimary: true },
    select: { id: true, name: true, type: true },
  });

  // Handle automatic collections - compute games dynamically
  if (collection.type === "automatic" && collection.autoRuleType) {
    const games = await getAutomaticCollectionGames(
      collection.autoRuleType,
      collection.autoRuleConfig
    );

    // Efficiently check which games are in the primary collection
    const gameIds = games.map(g => g.id);
    if (gameIds.length > 0 && primaryCollection) {
      // Only fetch memberships for the primary collection (much more efficient)
      const primaryMemberships = (
        await Promise.all(
          chunk(gameIds).map((part) =>
            prisma.collectionGame.findMany({
              where: { collectionId: primaryCollection.id, gameId: { in: part }, ...OWNED },
              select: { gameId: true },
            })
          )
        )
      ).flat();

      // Create a Set for O(1) lookup
      const gamesInPrimaryCollection = new Set(primaryMemberships.map(m => m.gameId));

      // Attach minimal collection info - only primary collection membership
      games.forEach(game => {
        game.collections = gamesInPrimaryCollection.has(game.id)
          ? [{ id: primaryCollection.id, name: primaryCollection.name, type: primaryCollection.type }]
          : [];
      });
    } else {
      // No primary collection or no games, mark all as not in collection
      games.forEach(game => {
        game.collections = [];
      });
    }

    // Populate relationships for grouping
    await populateGameRelationships(games, visibility);

    return {
      id: collection.id,
      name: collection.name,
      slug: collection.slug,
      description: collection.description,
      type: collection.type,
      isPrimary: collection.isPrimary,
      isPublic: collection.isPublic,
      shareToken: collection.shareToken,
      bggUsername: collection.bggUsername,
      lastSyncedAt: collection.lastSyncedAt,
      syncSchedule: collection.syncSchedule,
      autoScrapeNewGames: collection.autoScrapeNewGames,
      autoRuleType: collection.autoRuleType,
      gameCount: games.length,
      previewImages: games
        .slice(0, 4)
        .map((g) => g.selectedThumbnail || g.thumbnail || g.image)
        .filter((img): img is string => img !== null),
      games,
    };
  }

  // Filter to only include games that have been scraped (have full data)
  const scrapedGamesById = collection.games
    .filter((cg: CollectionGameWithGame) => cg.game.lastScraped !== null);

  // Get primary collection memberships
  const gameIdsById = scrapedGamesById.map((cg: CollectionGameWithGame) => cg.game.id);
  let gamesInPrimaryById = new Set<string>();
  
  if (gameIdsById.length > 0 && primaryCollection) {
    const primaryMemberships = (
      await Promise.all(
        chunk(gameIdsById).map((part) =>
          prisma.collectionGame.findMany({
            where: { collectionId: primaryCollection.id, gameId: { in: part }, ...OWNED },
            select: { gameId: true },
          })
        )
      )
    ).flat();
    gamesInPrimaryById = new Set(primaryMemberships.map(m => m.gameId));
  }

  // Transform games with contributor + isInPrimaryCollection
  const games = scrapedGamesById
    .map((cg: CollectionGameWithGame) => {
      const game = transformGame(cg.game);
      if (!game) return null;
      
      game.contributorId = cg.contributorId;
      game.contributor = cg.contributor
        ? { id: cg.contributor.id, displayName: cg.contributor.displayName }
        : null;
      game.isInPrimaryCollection = gamesInPrimaryById.has(game.id);
      game.collections = gamesInPrimaryById.has(game.id) && primaryCollection
        ? [{ id: primaryCollection.id, name: primaryCollection.name, type: primaryCollection.type }]
        : [];
      
      return game;
    })
    .filter((g: GameData | null): g is GameData => g !== null);

  // Populate relationships for grouping
  await populateGameRelationships(games, visibility);

  return {
    id: collection.id,
    name: collection.name,
    slug: collection.slug,
    description: collection.description,
    type: collection.type,
    isPrimary: collection.isPrimary,
    isPublic: collection.isPublic,
    shareToken: collection.shareToken,
    bggUsername: collection.bggUsername,
    lastSyncedAt: collection.lastSyncedAt,
    syncSchedule: collection.syncSchedule,
    autoScrapeNewGames: collection.autoScrapeNewGames,
    autoRuleType: collection.autoRuleType,
    gameCount: collection._count.games,
    previewImages: collection.games
      .slice(0, 4)
      .map((cg: CollectionGameWithGame) => cg.game.selectedThumbnail || cg.game.thumbnail || cg.game.image)
      .filter((img: string | null): img is string => img !== null),
    games,
  };
}

/**
 * Get a specific collection by its slug with all its games
 */
export async function getCollectionBySlug(
  slug: string,
  visibility: Visibility | null = null
): Promise<CollectionWithGames | null> {
  const collection = await prisma.collection.findUnique({
    where: { slug },
    include: {
      games: {
        include: {
          game: true,
          contributor: true,
        },
        where: OWNED,
        orderBy: { addedAt: "desc" },
      },
      _count: {
        select: { games: { where: OWNED } },
      },
    },
  });

  if (!collection) return null;

  // Find the primary collection once (for efficiency)
  const primaryCollection = await prisma.collection.findFirst({
    where: { isPrimary: true },
    select: { id: true, name: true, type: true },
  });

  // Handle automatic collections - compute games dynamically
  if (collection.type === "automatic" && collection.autoRuleType) {
    const games = await getAutomaticCollectionGames(
      collection.autoRuleType,
      collection.autoRuleConfig
    );

    // Efficiently check which games are in the primary collection
    const gameIds = games.map(g => g.id);
    if (gameIds.length > 0 && primaryCollection) {
      // Only fetch memberships for the primary collection (much more efficient)
      const primaryMemberships = (
        await Promise.all(
          chunk(gameIds).map((part) =>
            prisma.collectionGame.findMany({
              where: { collectionId: primaryCollection.id, gameId: { in: part }, ...OWNED },
              select: { gameId: true },
            })
          )
        )
      ).flat();

      // Create a Set for O(1) lookup
      const gamesInPrimaryCollection = new Set(primaryMemberships.map(m => m.gameId));

      // Attach minimal collection info - only primary collection membership
      games.forEach(game => {
        game.collections = gamesInPrimaryCollection.has(game.id)
          ? [{ id: primaryCollection.id, name: primaryCollection.name, type: primaryCollection.type }]
          : [];
      });
    } else {
      // No primary collection or no games, mark all as not in collection
      games.forEach(game => {
        game.collections = [];
      });
    }

    // Populate relationships for grouping
    await populateGameRelationships(games, visibility);

    return {
      id: collection.id,
      name: collection.name,
      slug: collection.slug,
      description: collection.description,
      type: collection.type,
      isPrimary: collection.isPrimary,
      isPublic: collection.isPublic,
      shareToken: collection.shareToken,
      bggUsername: collection.bggUsername,
      lastSyncedAt: collection.lastSyncedAt,
      syncSchedule: collection.syncSchedule,
      autoScrapeNewGames: collection.autoScrapeNewGames,
      autoRuleType: collection.autoRuleType,
      gameCount: games.length,
      previewImages: games
        .slice(0, 4)
        .map((g) => g.selectedThumbnail || g.thumbnail || g.image)
        .filter((img): img is string => img !== null),
      games,
    };
  }

  // Filter to only include games that have been scraped (have full data)
  const scrapedGamesBySlug = collection.games
    .filter((cg: CollectionGameWithGame) => cg.game.lastScraped !== null);

  // Get primary collection memberships
  const gameIdsBySlug = scrapedGamesBySlug.map((cg: CollectionGameWithGame) => cg.game.id);
  let gamesInPrimaryBySlug = new Set<string>();
  
  if (gameIdsBySlug.length > 0 && primaryCollection) {
    const primaryMemberships = (
      await Promise.all(
        chunk(gameIdsBySlug).map((part) =>
          prisma.collectionGame.findMany({
            where: { collectionId: primaryCollection.id, gameId: { in: part }, ...OWNED },
            select: { gameId: true },
          })
        )
      )
    ).flat();
    gamesInPrimaryBySlug = new Set(primaryMemberships.map(m => m.gameId));
  }

  // Transform games with contributor + isInPrimaryCollection
  const games = scrapedGamesBySlug
    .map((cg: CollectionGameWithGame) => {
      const game = transformGame(cg.game);
      if (!game) return null;
      
      game.addedAt = cg.addedAt?.toISOString();
      game.contributorId = cg.contributorId;
      game.contributor = cg.contributor
        ? { id: cg.contributor.id, displayName: cg.contributor.displayName }
        : null;
      game.isInPrimaryCollection = gamesInPrimaryBySlug.has(game.id);
      game.collections = gamesInPrimaryBySlug.has(game.id) && primaryCollection
        ? [{ id: primaryCollection.id, name: primaryCollection.name, type: primaryCollection.type }]
        : [];
      
      return game;
    })
    .filter((g: GameData | null): g is GameData => g !== null);

  // Populate relationships for grouping
  await populateGameRelationships(games, visibility);

  return {
    id: collection.id,
    name: collection.name,
    slug: collection.slug,
    description: collection.description,
    type: collection.type,
    isPrimary: collection.isPrimary,
    isPublic: collection.isPublic,
    shareToken: collection.shareToken,
    bggUsername: collection.bggUsername,
    lastSyncedAt: collection.lastSyncedAt,
    syncSchedule: collection.syncSchedule,
    autoScrapeNewGames: collection.autoScrapeNewGames,
    autoRuleType: collection.autoRuleType,
    gameCount: collection._count.games,
    previewImages: collection.games
      .slice(0, 4)
      .map((cg: CollectionGameWithGame) => cg.game.selectedThumbnail || cg.game.thumbnail || cg.game.image)
      .filter((img: string | null): img is string => img !== null),
    games,
  };
}
