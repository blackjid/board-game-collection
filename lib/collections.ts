import type { Collection, Game, Prisma } from "@prisma/client";
import prisma from "./prisma";
import { chunk } from "./chunk";
import { transformGame, type GameData } from "./game-data";
import { populateGameRelationships } from "./game-relationships";
import { prismaCode } from "./http-error";
import { OWNED } from "./ownership";
import { getSmartListGames, requestSmartListResolver, storedRule } from "./smart-lists";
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

export interface CollectionSummary {
  id: string;
  name: string;
  slug: string | null;
  description: string | null;
  type: string; // "manual" | "automatic"; older primaries still say "bgg_sync"
  isPrimary: boolean;
  isPublic: boolean;
  isLocked: boolean;
  isWishlist: boolean;
  shareToken: string | null;
  autoRuleType?: string | null; // For automatic collections: see lib/smart-list-rules.ts
  autoRuleConfig?: string | null;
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
  | "isLocked"
  | "isWishlist"
  | "shareToken"
  | "autoRuleType"
  | "autoRuleConfig"
  | "gameCount"
> & {
  /** A manual list's small picture */
  cover: string | null;
};

export interface CollectionWithGames extends CollectionSummary {
  games: GameData[];
}

// ============================================================================
// Collection Settings (Legacy compatibility)
// ============================================================================

export interface CollectionSettings {
  /** Null until there is a primary collection */
  id: string | null;
  collectionName: string | null;
}

/**
 * Get collection settings from the primary collection
 * This provides backward compatibility with code expecting the old Settings model
 */
export async function getCollectionSettings(): Promise<CollectionSettings> {
  const primaryCollection = await getPrimaryCollection();

  return {
    id: primaryCollection?.id ?? null,
    collectionName: primaryCollection?.name || null,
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
    isLocked: collection.isLocked,
    isWishlist: collection.isWishlist,
    shareToken: collection.shareToken,
    autoRuleType: collection.autoRuleType,
    autoRuleConfig: collection.autoRuleConfig,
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

  const resolve = requestSmartListResolver();
  return Promise.all(
    collections.map(async (collection) => {
      if (collection.type === "automatic") {
        const games = await resolve(storedRule(collection));
        return collectionSummary(collection, games.length, previewImages(games));
      }
      return collectionSummary(
        collection, collection._count.games, previewImages(collection.games.map(({ game }) => game))
      );
    })
  );
}

/**
 * Get manual lists only (for "Add to List" dropdown)
 * Returns a simplified list structure with just id, name, and game IDs
 */
export interface ManualListSummary {
  id: string;
  name: string;
  isLocked: boolean;
  isWishlist: boolean;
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
    isLocked: collection.isLocked,
    isWishlist: collection.isWishlist,
    gameIds: collection.games.map((cg) => cg.gameId),
  }));
}

/** The lists a game is in, smart ones included. Signed-in viewers only */
export async function getListsOfGame(
  gameId: string
): Promise<{ name: string; slug: string; contributor?: string }[]> {
  const lists = await prisma.collection.findMany({
    where: {
      isPrimary: false,
      OR: [{ type: "automatic" }, { games: { some: { gameId, ...OWNED } } }],
    },
    include: {
      games: {
        where: { gameId, ...OWNED },
        include: { contributor: { select: { displayName: true } } },
      },
    },
    orderBy: { name: "asc" },
  });
  const resolve = requestSmartListResolver();
  const found = await Promise.all(
    lists.map(async ({ type, name, slug, games, ...rule }) => {
      const holds =
        type === "automatic"
          ? (await resolve(storedRule(rule))).some((game) => game.id === gameId)
          : true;
      const contributor = type === "automatic" ? undefined : games[0]?.contributor?.displayName;
      return holds && slug ? [{ name, slug, ...(contributor && { contributor }) }] : [];
    })
  );
  return found.flat();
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
  if (collection.type === "automatic") {
    // All of them are on the home page, so in the primary collection
    const games = (await getSmartListGames(collection)).map((game) => ({
      ...transformGame(game),
      collections: primary ? [primary] : [],
    }));
    await populateGameRelationships(games, visibility);
    return { ...collectionSummary(collection, games.length, previewImages(games)), games };
  }

  const scrapedLinks = collection.games.filter(({ game }) => game.lastScraped !== null);
  const memberships = await getPrimaryMemberships(primary?.id, scrapedLinks.map(({ game }) => game.id));
  const games = scrapedLinks.map((link) => {
    const removedAt = memberships.get(link.game.id);
    const isInPrimaryCollection = removedAt === null;
    return {
      ...transformGame(link.game),
      ...("slug" in where && { addedAt: link.addedAt?.toISOString() }),
      contributorId: link.contributorId,
      contributor: link.contributor
        ? { id: link.contributor.id, displayName: link.contributor.displayName }
        : null,
      isInPrimaryCollection,
      // Visitors are not told what was once owned
      ...(removedAt && !visibility && { previouslyOwned: true }),
      collections: primary && isInPrimaryCollection ? [primary] : [],
    };
  });
  await populateGameRelationships(games, visibility);
  const images = previewImages(collection.games.map(({ game }) => game));
  return { ...collectionSummary(collection, collection._count.games, images), games };
}

/** By game id, when it left the primary collection: null for those still in it */
async function getPrimaryMemberships(primaryId: string | undefined, gameIds: string[]) {
  if (!primaryId) return new Map<string, Date | null>();
  const memberships = await Promise.all(
    chunk(gameIds).map((ids) => prisma.collectionGame.findMany({
      where: { collectionId: primaryId, gameId: { in: ids } },
      select: { gameId: true, removedAt: true },
    }))
  );
  return new Map(memberships.flat().map(({ gameId, removedAt }) => [gameId, removedAt]));
}
