import type { Collection, Game, Prisma } from "@prisma/client";
import prisma from "./prisma";
import { chunk } from "./chunk";
import { transformGame, type GameData } from "./game-data";
import { populateGameRelationships } from "./game-relationships";
import { prismaCode } from "./http-error";
import { NOT_PREVIOUSLY_OWNED, OWNED } from "./ownership";
import type { Visibility } from "./visibility";

/** Read the primary collection, optionally selecting fields or including relations. */
export function getPrimaryCollection<Options extends Pick<Prisma.CollectionFindFirstArgs, "select" | "include">>(
  options?: Prisma.SelectSubset<Options, Prisma.CollectionFindFirstArgs>
) {
  const query = { ...(options as Prisma.CollectionFindFirstArgs | undefined), where: { isPrimary: true } };
  return prisma.collection.findFirst<Options>(query as unknown as Prisma.SelectSubset<Options, Prisma.CollectionFindFirstArgs>);
}

export async function getOrCreatePrimaryCollection(data: Omit<Prisma.CollectionCreateInput, "isPrimary">) {
  const primary = await getPrimaryCollection();
  if (primary) return { collection: primary, created: false };

  try {
    const collection = await prisma.collection.create({ data: { ...data, isPrimary: true } });
    return { collection, created: true };
  } catch (error) {
    // A concurrent request may have created the primary after our first read.
    if (prismaCode(error) !== "P2002") throw error;
    const collection = await getPrimaryCollection();
    if (!collection) throw error;
    return { collection, created: false };
  }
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
async function getAutomaticCollectionGameCount(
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
  const primaryCollection = await getPrimaryCollection();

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

type PreviewGame = Pick<Game, "selectedThumbnail" | "thumbnail" | "image">;

function previewImages(games: PreviewGame[]): string[] {
  return games
    .slice(0, 4)
    .map((game) => game.selectedThumbnail || game.thumbnail || game.image)
    .filter((image): image is string => image !== null);
}

function collectionSummary(
  collection: Collection,
  gameCount: number,
  images: string[]
): CollectionSummary {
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
    gameCount,
    previewImages: images,
  };
}

const ownedGameCount = { select: { games: { where: OWNED } } } as const;

/** Get all collections with their game counts and preview images. */
export async function getCollections(): Promise<CollectionSummary[]> {
  const collections = await prisma.collection.findMany({
    include: {
      games: {
        include: {
          game: { select: { selectedThumbnail: true, thumbnail: true, image: true } },
        },
        where: OWNED,
        orderBy: { addedAt: "desc" },
        take: 4,
      },
      _count: ownedGameCount,
    },
    orderBy: [{ isPrimary: "desc" }, { type: "asc" }, { updatedAt: "desc" }],
  });

  const summaries: CollectionSummary[] = [];
  for (const collection of collections) {
    if (collection.type === "automatic" && collection.autoRuleType) {
      const [gameCount, games] = await Promise.all([
        getAutomaticCollectionGameCount(collection.autoRuleType, collection.autoRuleConfig),
        getAutomaticCollectionGames(collection.autoRuleType, collection.autoRuleConfig),
      ]);
      summaries.push(collectionSummary(collection, gameCount, previewImages(games)));
    } else {
      summaries.push(collectionSummary(
        collection, collection._count.games, previewImages(collection.games.map(({ game }) => game))
      ));
    }
  }
  return summaries;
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

/** The list a share token opens, for a link back to it */
export async function getSharedList(token: string): Promise<{ name: string; slug: string } | null> {
  const list = await prisma.collection.findUnique({
    where: { shareToken: token },
    select: { name: true, slug: true },
  });
  return list?.slug ? { name: list.name, slug: list.slug } : null;
}

export function getCollectionWithGames(
  collectionId: string,
  visibility: Visibility | null = null
): Promise<CollectionWithGames | null> {
  return findCollectionWithGames({ id: collectionId }, visibility);
}

export function getCollectionBySlug(
  slug: string,
  visibility: Visibility | null = null
): Promise<CollectionWithGames | null> {
  return findCollectionWithGames({ slug }, visibility);
}

async function findCollectionWithGames(
  where: { id: string } | { slug: string },
  visibility: Visibility | null
): Promise<CollectionWithGames | null> {
  const collection = await prisma.collection.findUnique({
    where,
    include: {
      games: {
        include: { game: true, contributor: true },
        where: OWNED,
        orderBy: { addedAt: "desc" },
      },
      _count: ownedGameCount,
    },
  });
  if (!collection) return null;

  const primary = await getPrimaryCollection({ select: { id: true, name: true, type: true } });
  if (collection.type === "automatic" && collection.autoRuleType) {
    const games = await getAutomaticCollectionGames(collection.autoRuleType, collection.autoRuleConfig);
    const ownedIds = await getPrimaryMemberships(primary?.id, games.map((game) => game.id));
    for (const game of games) {
      game.collections = primary && ownedIds.has(game.id) ? [primary] : [];
    }
    await populateGameRelationships(games, visibility);
    return { ...collectionSummary(collection, games.length, previewImages(games)), games };
  }

  const scrapedLinks = collection.games.filter(({ game }) => game.lastScraped !== null);
  const ownedIds = await getPrimaryMemberships(primary?.id, scrapedLinks.map(({ game }) => game.id));
  const games = scrapedLinks.map((link) => {
    const isInPrimaryCollection = ownedIds.has(link.game.id);
    return {
      ...transformGame(link.game),
      ...("slug" in where && { addedAt: link.addedAt?.toISOString() }),
      contributorId: link.contributorId,
      contributor: link.contributor
        ? { id: link.contributor.id, displayName: link.contributor.displayName }
        : null,
      isInPrimaryCollection,
      collections: primary && isInPrimaryCollection ? [primary] : [],
    };
  });
  await populateGameRelationships(games, visibility);
  const images = previewImages(collection.games.map(({ game }) => game));
  return { ...collectionSummary(collection, collection._count.games, images), games };
}

async function getPrimaryMemberships(primaryId: string | undefined, gameIds: string[]) {
  if (!primaryId) return new Set<string>();
  const memberships = await Promise.all(
    chunk(gameIds).map((ids) => prisma.collectionGame.findMany({
      where: { collectionId: primaryId, gameId: { in: ids }, ...OWNED },
      select: { gameId: true },
    }))
  );
  return new Set(memberships.flat().map(({ gameId }) => gameId));
}
