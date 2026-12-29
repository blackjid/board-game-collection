import prisma from "./prisma";
import { chunk } from "./chunk";
import { IN_A_COLLECTION } from "./ownership";
import type { GameData } from "./game-data";
import type { Visibility } from "./visibility";

/**
 * Populate relationships for a list of games
 * This is more efficient than fetching relationships for each game individually
 */
export async function populateGameRelationships(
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
      where: { gameId: { in: Array.from(relatedGameIds) }, ...IN_A_COLLECTION },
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
