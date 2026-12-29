import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getPrimaryCollection } from "@/lib/collections";
import { parseGameArrays } from "@/lib/game-data";
import { enqueueScrape } from "@/lib/scrape-queue";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute, check, readJson } from "@/lib/api-route";
import { getCurrentUser, requireCollectionManager } from "@/lib/auth";
import { deleteGame } from "@/lib/delete-game";
import { getVisibility } from "@/lib/visibility";
import { IN_A_COLLECTION, removeLinks } from "@/lib/ownership";
import { fulfilWishes } from "@/lib/wishlist";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;

  const game = await prisma.game.findUnique({
    where: { id },
    include: {
      collections: {
        include: {
          collection: {
            select: { id: true, name: true, type: true, isPrimary: true },
          },
        },
      },
      // Get expansions (games that expand this one)
      relationshipsTo: {
        where: { type: "expands" },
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

  const visibility = await getVisibility(
    await getCurrentUser(),
    request.nextUrl.searchParams.get("token")
  );

  if (!game || (visibility && !visibility.gameIds.has(id))) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  const memberOf = game.collections.filter(
    (cg) => !cg.removedAt && (!visibility || visibility.collectionIds.has(cg.collection.id))
  );

  const relationshipsTo = visibility
    ? game.relationshipsTo.filter((r) => visibility.ownedIds.has(r.fromGameId))
    : game.relationshipsTo;

  // Get expansion IDs that are scraped
  const expansionIds = relationshipsTo
    .filter((r) => r.fromGame.lastScraped !== null)
    .map((r) => r.fromGame.id);

  // Check which expansions are in a collection
  const expansionsInCollection = new Set<string>(visibility?.ownedIds);
  if (!visibility && expansionIds.length > 0) {
    const memberships = await prisma.collectionGame.findMany({
      where: { gameId: { in: expansionIds }, ...IN_A_COLLECTION },
      select: { gameId: true },
      distinct: ["gameId"],
    });
    memberships.forEach((m) => expansionsInCollection.add(m.gameId));
  }

  // Sold expansions can still have been played: signed-in viewers may pick them
  const soldExpansions = new Set<string>();
  if (!visibility && expansionIds.length > 0) {
    const links = await prisma.collectionGame.findMany({
      where: { gameId: { in: expansionIds }, removedAt: { not: null } },
      select: { gameId: true },
    });
    links
      .filter((l) => !expansionsInCollection.has(l.gameId))
      .forEach((l) => soldExpansions.add(l.gameId));
  }

  // Build expansions array with inCollection status
  const expansions = relationshipsTo
    .filter((r) => r.fromGame.lastScraped !== null)
    .map((r) => ({
      id: r.fromGame.id,
      name: r.fromGame.name,
      thumbnail: r.fromGame.selectedThumbnail || r.fromGame.thumbnail || r.fromGame.image,
      inCollection: expansionsInCollection.has(r.fromGame.id),
      ...(soldExpansions.has(r.fromGame.id) && { previouslyOwned: true }),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Parse JSON fields
  const parsedGame = {
    ...game,
    isActive: memberOf.length > 0, // Active if in any collection
    ...parseGameArrays(game),
    collections: memberOf.map((cg) => ({
      id: cg.collection.id,
      name: cg.collection.name,
      type: cg.collection.type,
      isPrimary: cg.collection.isPrimary,
    })),
    expansions,
    // Remove the raw relationshipsTo from response
    relationshipsTo: undefined,
  };

  return NextResponse.json({ game: parsedGame });
}

export const PATCH = apiRoute("Failed to update game", updateGame, "Game not found");

async function updateGame(request: NextRequest, { params }: RouteParams) {
  const denied = await denyUnlessCollectionManager();
  if (denied) return denied;

  const { id } = await params;
  const body = await readJson(request);

  const game = await prisma.game.findUnique({ where: { id } });
  if (!game) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  // Handle isActive by adding/removing from primary collection
  if (typeof body.isActive === "boolean") {
    const primaryCollection = await getPrimaryCollection();

    if (primaryCollection) {
      if (body.isActive) {
        // Add to primary collection
        await prisma.collectionGame.upsert({
          where: {
            collectionId_gameId: {
              collectionId: primaryCollection.id,
              gameId: id,
            },
          },
          create: {
            collectionId: primaryCollection.id,
            gameId: id,
          },
          update: {},
        });
        await prisma.collectionGame.updateMany({
          where: { collectionId: primaryCollection.id, gameId: id, removedAt: { not: null } },
          data: { removedAt: null },
        });
        await fulfilWishes(prisma, [id]);
        if (!game.lastScraped) {
          // Added either way
          await enqueueScrape(id, game.name).catch((error) =>
            console.error(`Failed to queue game ${id} for scraping:`, error)
          );
        }
      } else {
        // Remove from primary collection
        const link = await prisma.collectionGame.findFirst({
          where: { collectionId: primaryCollection.id, gameId: id },
        });
        if (link) await removeLinks(prisma, true, [link]);
      }
    }
  }

  // Fetch updated game
  const updatedGame = await prisma.game.findUnique({
    where: { id },
    include: {
      collections: {
        include: {
          collection: {
            select: { id: true, name: true, type: true, isPrimary: true },
          },
        },
      },
    },
  });

  return NextResponse.json({ game: updatedGame });
}

/**
 * DELETE /api/games/[id]
 * Erase a game with its plays, for good. The body's `plays` is how many the user
 * was told would go: see GET /api/games/[id]/deletion
 */
export const DELETE = apiRoute(
  "Failed to delete game",
  async (request: NextRequest, { params }: RouteParams) => {
    const user = await requireCollectionManager();
    const { plays } = await readJson(request);
    check(Number.isInteger(plays), "The number of plays is required");
    await deleteGame((await params).id, user, plays as number);
    return NextResponse.json({ success: true });
  },
  "Game not found"
);
