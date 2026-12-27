import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { getPrimaryCollection } from "./collections";
import { OWNED } from "./ownership";
import { populateGameRelationships } from "./game-relationships";
import { transformGame, type GameData } from "./game-data";
import type { Visibility } from "./visibility";

// Client components import these from "./game-data": this module reaches Prisma
export type { GameData, GameGroup, GameListData, GameRelationshipRef } from "./game-data";
export { getDisplayImage, getExpansionCount, groupGamesByBaseGame } from "./game-data";

// ============================================================================
// Game Queries
// ============================================================================

/**
 * The set the home page lists: the primary collection's games, but synced ones
 * only once scraped. A game added by hand shows at once. The home header and
 * sidebar count the same set. Null without a primary collection.
 */
export async function homeGamesWhere(): Promise<Prisma.CollectionGameWhereInput | null> {
  const primary = await getPrimaryCollection({ select: { id: true } });
  return (
    primary && {
      collectionId: primary.id,
      ...OWNED,
      OR: [{ addedBy: "manual" }, { game: { lastScraped: { not: null } } }],
    }
  );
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
      gameData.collections = [];
      gameData.addedAt = cg.addedAt?.toISOString();
      gameMap.set(gameId, gameData);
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
      OR: [{ addedBy: "manual" }, { game: { lastScraped: { not: null } } }],
    },
    include: { game: true, collection: { select: { id: true, name: true, type: true } } },
    orderBy: { game: { name: "asc" } },
  });
  const games = links.map((link) => ({
    ...transformGame(link.game),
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
  const memberOf = game.collections.filter(
    (cg) => !cg.removedAt && (!visibility || visibility.collectionIds.has(cg.collection.id))
  );
  gameData.collections = memberOf.map((cg) => ({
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
