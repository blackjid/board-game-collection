import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getPrimaryCollection } from "@/lib/collections";
import { OWNED } from "@/lib/ownership";
import { generateUniqueSlug } from "@/lib/slug";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute, check, checkLength, readJson } from "@/lib/api-route";
import { assertChosenByHand } from "@/lib/smart-lists";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/collections/[id]/duplicate
 * Duplicate a collection with a new name
 * Only copies games that exist in the primary collection
 */
export const POST = apiRoute(
  "Failed to duplicate collection",
  async (request: NextRequest, { params }: RouteParams) => {
    const { id: sourceCollectionId } = await params;

    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    const body = await readJson(request);
    const { name } = body;

    checkLength(name, "Name", 100);
    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Collection name is required" },
        { status: 400 }
      );
    }

    // Check source collection exists
    const sourceCollection = await prisma.collection.findUnique({
      where: { id: sourceCollectionId },
      include: {
        games: {
          where: OWNED,
          include: {
            game: true,
          },
        },
      },
    });

    if (!sourceCollection) {
      return NextResponse.json(
        { error: "Source collection not found" },
        { status: 404 }
      );
    }

    // Its games are computed: there are none to copy
    assertChosenByHand(sourceCollection);
    // Only owned games are copied, and a wishlist has none
    check(!sourceCollection.isWishlist, "A wishlist cannot be duplicated");

    // Get primary collection
    const primaryCollection = await getPrimaryCollection({
      include: {
        games: {
          where: OWNED,
          select: {
            gameId: true,
          },
        },
      },
    });

    if (!primaryCollection) {
      return NextResponse.json(
        { error: "Primary collection not found" },
        { status: 404 }
      );
    }

    // Get set of game IDs in primary collection
    const primaryGameIds = new Set(
      primaryCollection.games.map((cg) => cg.gameId)
    );

    // Filter games that are in primary collection
    const gamesToCopy = sourceCollection.games.filter((cg) =>
      primaryGameIds.has(cg.gameId)
    );

    // Generate a unique slug for the new collection
    const slug = await generateUniqueSlug(name.trim());

    // Create new collection
    const newCollection = await prisma.collection.create({
      data: {
        name: name.trim(),
        slug,
        description: sourceCollection.description,
        type: "manual",
        isPrimary: false,
      },
    });

    // Add games to new collection
    if (gamesToCopy.length > 0) {
      await prisma.collectionGame.createMany({
        data: gamesToCopy.map((cg) => ({
          collectionId: newCollection.id,
          gameId: cg.gameId,
          addedBy: "manual",
          contributorId: cg.contributorId,
        })),
      });
    }

    return NextResponse.json({
      collection: {
        id: newCollection.id,
        name: newCollection.name,
        slug: newCollection.slug,
        description: newCollection.description,
        gameCount: gamesToCopy.length,
        createdAt: newCollection.createdAt,
        updatedAt: newCollection.updatedAt,
      },
      gamesAdded: gamesToCopy.length,
      gamesSkipped: sourceCollection.games.length - gamesToCopy.length,
    });
  }
);
