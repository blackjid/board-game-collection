import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, readJson } from "@/lib/api-route";
import { getCurrentUser } from "@/lib/auth";
import { getVisibility } from "@/lib/visibility";
import { hasHistory, OWNED } from "@/lib/ownership";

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
      where: { gameId: { in: expansionIds }, ...OWNED },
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
    categories: game.categories ? JSON.parse(game.categories) : [],
    mechanics: game.mechanics ? JSON.parse(game.mechanics) : [],
    availableImages: game.availableImages ? JSON.parse(game.availableImages) : [],
    componentImages: game.componentImages ? JSON.parse(game.componentImages) : [],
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
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const { id } = await params;
  const body = await readJson(request);

  const game = await prisma.game.findUnique({ where: { id } });
  if (!game) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  // Handle isActive by adding/removing from primary collection
  if (typeof body.isActive === "boolean") {
    const primaryCollection = await prisma.collection.findFirst({
      where: { isPrimary: true },
    });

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
            addedBy: "manual",
          },
          update: {},
        });
        // Put back by hand: the sync must not mark it again
        await prisma.collectionGame.updateMany({
          where: { collectionId: primaryCollection.id, gameId: id, removedAt: { not: null } },
          data: { removedAt: null, addedBy: "manual" },
        });
      } else {
        // Remove from primary collection, keeping a record with a date or notes
        const where = { collectionId: primaryCollection.id, gameId: id };
        const link = await prisma.collectionGame.findFirst({ where });
        if (link && hasHistory(link)) {
          await prisma.collectionGame.update({
            where: { id: link.id },
            data: { removedAt: link.removedAt ?? new Date() },
          });
        } else {
          await prisma.collectionGame.deleteMany({ where });
        }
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
