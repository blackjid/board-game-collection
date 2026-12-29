import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { removeLinks } from "@/lib/ownership";
import { enqueueScrape } from "@/lib/scrape-queue";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute, check, isOptionalText, isText, readJson } from "@/lib/api-route";
import { isBggId } from "@/lib/game-id";
import { assertChosenByHand } from "@/lib/smart-lists";
import { assertUnlocked } from "@/lib/list-lock";
import { assertNotOwned, fulfilWishes } from "@/lib/wishlist";

interface RouteParams {
  params: Promise<{ id: string }>;
}

interface AddGameBody {
  gameId: string;
  // Optional: for games from BGG search that don't exist locally
  name?: string;
  yearPublished?: number | null;
  isExpansion?: boolean;
  // Optional: who contributed this game to the list (null = me/owner)
  contributorId?: string | null;
}

/**
 * POST /api/collections/[id]/games
 * Add a game to a collection
 * If the game doesn't exist locally, it will be created and queued for scraping
 */
export const POST = apiRoute(
  "Failed to add game to collection",
  async (request: NextRequest, { params }: RouteParams) => {
    const { id: collectionId } = await params;

    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    const body = await readJson<AddGameBody>(request);
    const { gameId, name, yearPublished, isExpansion, contributorId } = body;

    if (!isText(gameId, 64) || !gameId) {
      return NextResponse.json(
        { error: "gameId is required" },
        { status: 400 }
      );
    }

    check(isOptionalText(contributorId, 64), "Invalid contributorId");
    check(isOptionalText(name, 300), "name must be at most 300 characters");
    check(yearPublished == null || Number.isInteger(yearPublished), "Invalid yearPublished");
    check(isExpansion === undefined || typeof isExpansion === "boolean", "Invalid isExpansion");

    // Check collection exists
    const collection = await prisma.collection.findUnique({
      where: { id: collectionId },
    });
    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }
    assertChosenByHand(collection);
    assertUnlocked(collection);

    if (collection.isWishlist) await assertNotOwned(prisma, [gameId]);

    // Check if game already in this collection
    const existingLink = await prisma.collectionGame.findUnique({
      where: {
        collectionId_gameId: { collectionId, gameId },
      },
    });
    // A previously owned game can be added again, below
    if (existingLink && !existingLink.removedAt) {
      return NextResponse.json(
        { error: "Game is already in this collection" },
        { status: 400 }
      );
    }

    // Check if game exists locally
    let game = await prisma.game.findUnique({ where: { id: gameId } });
    let wasCreated = false;
    let queuedForScraping = false;

    if (!game) {
      // Game doesn't exist - create it as a manual addition
      if (!name) {
        return NextResponse.json(
          { error: "name is required for games not in the database" },
          { status: 400 }
        );
      }

      check(isBggId(gameId), "gameId must be a BoardGameGeek id (digits only)");

      game = await prisma.game.create({
        data: {
          id: gameId,
          name,
          yearPublished: yearPublished ?? null,
          isExpansion: isExpansion ?? false,
        },
      });
      wasCreated = true;

      // Queue for background scraping; the game is added either way
      try {
        await enqueueScrape(gameId, name);
        queuedForScraping = true;
      } catch (error) {
        console.error(`Failed to queue game ${gameId} for scraping:`, error);
      }
    }

    // Add game to collection
    const collectionGame = await prisma.collectionGame.upsert({
      where: { collectionId_gameId: { collectionId, gameId } },
      create: { collectionId, gameId, contributorId: contributorId ?? null },
      update: {
        removedAt: null,
        ...(contributorId !== undefined && { contributorId }),
      },
      include: {
        game: true,
        contributor: true,
      },
    });

    if (collection.isPrimary) await fulfilWishes(prisma, [gameId]);

    // Update collection's updatedAt
    await prisma.collection.update({
      where: { id: collectionId },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      success: true,
      wasCreated,
      queuedForScraping,
      game: {
        id: collectionGame.game.id,
        name: collectionGame.game.name,
        yearPublished: collectionGame.game.yearPublished,
        thumbnail:
          collectionGame.game.selectedThumbnail ||
          collectionGame.game.thumbnail ||
          collectionGame.game.image,
        lastScraped: collectionGame.game.lastScraped,
        addedAt: collectionGame.addedAt,
        contributorId: collectionGame.contributorId,
        contributor: collectionGame.contributor
          ? {
              id: collectionGame.contributor.id,
              displayName: collectionGame.contributor.displayName,
            }
          : null,
      },
    });
  }
);

/**
 * PATCH /api/collections/[id]/games
 * Update a game's metadata in a collection (e.g., contributor)
 */
export const PATCH = apiRoute(
  "Failed to update game in collection",
  async (request: NextRequest, { params }: RouteParams) => {
    const { id: collectionId } = await params;

    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    const body = await readJson(request);
    const { gameId, contributorId } = body;

    if (!isText(gameId, 64) || !gameId) {
      return NextResponse.json(
        { error: "gameId is required" },
        { status: 400 }
      );
    }

    check(isOptionalText(contributorId, 64), "Invalid contributorId");

    // Check collection exists
    const collection = await prisma.collection.findUnique({
      where: { id: collectionId },
    });
    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }
    assertChosenByHand(collection);

    // Check if game is in this collection
    const existingLink = await prisma.collectionGame.findUnique({
      where: {
        collectionId_gameId: { collectionId, gameId },
      },
    });
    if (!existingLink) {
      return NextResponse.json(
        { error: "Game is not in this collection" },
        { status: 404 }
      );
    }

    // Update the contributor
    const updatedCollectionGame = await prisma.collectionGame.update({
      where: {
        collectionId_gameId: { collectionId, gameId },
      },
      data: {
        contributorId: contributorId ?? null,
      },
      include: {
        game: true,
        contributor: true,
      },
    });

    // Update collection's updatedAt
    await prisma.collection.update({
      where: { id: collectionId },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      success: true,
      game: {
        id: updatedCollectionGame.game.id,
        name: updatedCollectionGame.game.name,
        contributorId: updatedCollectionGame.contributorId,
        contributor: updatedCollectionGame.contributor
          ? {
              id: updatedCollectionGame.contributor.id,
              displayName: updatedCollectionGame.contributor.displayName,
            }
          : null,
      },
    });
  }
);

/**
 * DELETE /api/collections/[id]/games
 * Remove a game from a collection (does not delete the game itself)
 */
export const DELETE = apiRoute(
  "Failed to remove game from collection",
  async (request: NextRequest, { params }: RouteParams) => {
    const { id: collectionId } = await params;

    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    const body = await readJson(request);
    const { gameId } = body;

    if (!isText(gameId, 64) || !gameId) {
      return NextResponse.json(
        { error: "gameId is required" },
        { status: 400 }
      );
    }

    // Check collection exists
    const collection = await prisma.collection.findUnique({
      where: { id: collectionId },
    });
    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }
    assertChosenByHand(collection);
    assertUnlocked(collection);

    // Check if game is in this collection
    const existingLink = await prisma.collectionGame.findUnique({
      where: {
        collectionId_gameId: { collectionId, gameId },
      },
    });
    if (!existingLink) {
      return NextResponse.json(
        { error: "Game is not in this collection" },
        { status: 404 }
      );
    }

    await removeLinks(prisma, collection.isPrimary, [existingLink]);

    // Update collection's updatedAt
    await prisma.collection.update({
      where: { id: collectionId },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({ success: true });
  }
);
