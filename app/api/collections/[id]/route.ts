import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getPrimaryCollection } from "@/lib/collections";
import { parseGameArrays } from "@/lib/game-data";
import { OWNED } from "@/lib/ownership";
import { generateUniqueSlug } from "@/lib/slug";
import { getSmartListGames, smartListResolver, storedRule } from "@/lib/smart-lists";
import { assertUnlocked } from "@/lib/list-lock";
import { assertNotOwned } from "@/lib/wishlist";
import { parseRule, ruleColumns } from "@/lib/smart-list-rules";
import { denyUnlessAdmin, denyUnlessCollectionManager } from "@/lib/api-auth";
import { canShareCollection } from "@/lib/roles";
import { getCurrentUser } from "@/lib/auth";
import {
  canViewCollection,
  contributorAccess,
  redactContributors,
} from "@/lib/visibility";
import { apiRoute, check, checkLength, isOptionalText, readJson } from "@/lib/api-route";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/collections/[id]
 * Get a single collection with all its games
 * Public and primary collections can be viewed without authentication
 * Private collections can be accessed via share token (?shareToken=xxx)
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const shareToken = request.nextUrl.searchParams.get("shareToken");

  try {
    const collection = await prisma.collection.findUnique({
      where: { id },
      include: {
        games: {
          include: {
            game: true,
            contributor: true,
          },
          where: OWNED,
          orderBy: { addedAt: "desc" },
        },
      },
    });

    // Get primary collection's game IDs for ownership indicator
    // (only needed for non-primary collections)
    let primaryGameIds: Set<string> = new Set();
    if (collection && !collection.isPrimary) {
      const primaryCollection = await getPrimaryCollection({
        select: {
          games: {
            where: OWNED,
            select: { gameId: true },
          },
        },
      });
      if (primaryCollection) {
        primaryGameIds = new Set(primaryCollection.games.map((g) => g.gameId));
      }
    }

    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    const user = await getCurrentUser();

    if (!canViewCollection(collection, user, shareToken)) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // A smart list stores no games: compute them
    const links =
      collection.type === "automatic"
        ? (await getSmartListGames(collection)).map((game) => ({
            game, gameId: game.id, contributor: null, contributorId: null, addedAt: undefined,
          }))
        : collection.games;

    // Transform games to include parsed JSON fields
    const games = links.map((cg) => ({
      id: cg.game.id,
      name: cg.game.name,
      yearPublished: cg.game.yearPublished,
      image: cg.game.selectedThumbnail || cg.game.image || cg.game.thumbnail,
      thumbnail: cg.game.thumbnail,
      selectedThumbnail: cg.game.selectedThumbnail,
      description: cg.game.description,
      minPlayers: cg.game.minPlayers,
      maxPlayers: cg.game.maxPlayers,
      minPlaytime: cg.game.minPlaytime,
      maxPlaytime: cg.game.maxPlaytime,
      rating: cg.game.rating,
      minAge: cg.game.minAge,
      isExpansion: cg.game.isExpansion,
      lastScraped: cg.game.lastScraped,
      ...parseGameArrays(cg.game),
      addedAt: cg.addedAt,
      // Contributor info (who brought this game to the list)
      contributorId: cg.contributorId,
      contributor: cg.contributor
        ? {
            id: cg.contributor.id,
            displayName: cg.contributor.displayName,
          }
        : null,
      // Ownership indicator (is this game in the primary collection?)
      isInPrimaryCollection: collection.isPrimary
        ? true
        : primaryGameIds.has(cg.game.id),
    }));

    return NextResponse.json({
      collection: {
        id: collection.id,
        name: collection.name,
        description: collection.description,
        type: collection.type,
        isPrimary: collection.isPrimary,
        isPublic: collection.isPublic,
        shareToken: canShareCollection(user, collection) ? collection.shareToken : undefined, // Admins only
        createdAt: user ? collection.createdAt : undefined,
        updatedAt: user ? collection.updatedAt : undefined,
        gameCount: games.length,
        games: redactContributors(games, contributorAccess(collection, user, shareToken)),
      },
    });
  } catch (error) {
    console.error("Failed to get collection:", error);
    return NextResponse.json(
      { error: "Failed to get collection" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/collections/[id]
 * Update a collection's name, description, sharing, lock, wishlist or rule
 */
export const PATCH = apiRoute(
  "Failed to update collection",
  async (request: NextRequest, { params }: RouteParams) => {
    const { id } = await params;

    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    const body = await readJson(request);
    const { name, description, isPublic, isLocked, isWishlist, rule } = body;

    // Validate that at least one field is being updated
    if ([name, description, isPublic, isLocked, isWishlist, rule].every((field) => field === undefined)) {
      return NextResponse.json(
        { error: "No fields to update" },
        { status: 400 }
      );
    }

    // Check collection exists
    const existing = await prisma.collection.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    // The main collection's own name and sharing are settings
    const adminOnly = existing.isPrimary ? await denyUnlessAdmin() : null;
    if (adminOnly) return adminOnly;

    // Build update data
    const updateData: Prisma.CollectionUpdateInput = {};
    if (rule !== undefined) {
      check(existing.type === "automatic", "Only a smart list has a rule");
      Object.assign(updateData, ruleColumns(parseRule(rule)));
    }
    if (name !== undefined) {
      checkLength(name, "Name", 100);
      if (typeof name !== "string" || name.trim().length === 0) {
        return NextResponse.json(
          { error: "Collection name cannot be empty" },
          { status: 400 }
        );
      }
      updateData.name = name.trim();
      // Regenerate slug when name changes
      updateData.slug = await generateUniqueSlug(name.trim(), id);
    }
    if (description !== undefined) {
      check(isOptionalText(description, 2000), "Description must be at most 2000 characters");
      updateData.description = description?.trim() || null;
    }
    if (isPublic !== undefined) {
      updateData.isPublic = isPublic === true;
    }
    if (isLocked !== undefined) {
      check(typeof isLocked === "boolean", "isLocked must be true or false");
      check(!existing.isPrimary && existing.type === "manual", "Only a list of chosen games can be locked");
      updateData.isLocked = isLocked;
    }
    if (isWishlist !== undefined) {
      check(typeof isWishlist === "boolean", "isWishlist must be true or false");
      check(!existing.isPrimary && existing.type === "manual", "Only a list of chosen games can be a wishlist");
      if (isWishlist && !existing.isWishlist) {
        const links = await prisma.collectionGame.findMany({ where: { collectionId: id }, select: { gameId: true } });
        await assertNotOwned(prisma, links.map((link) => link.gameId));
      }
      updateData.isWishlist = isWishlist;
    }

    const collection = await prisma.collection.update({
      where: { id },
      data: updateData,
      include: {
        _count: { select: { games: { where: OWNED } } },
      },
    });

    return NextResponse.json({
      collection: {
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        description: collection.description,
        isPublic: collection.isPublic,
        isLocked: collection.isLocked,
        isWishlist: collection.isWishlist,
        gameCount: collection.type === "automatic"
          ? (await smartListResolver()(storedRule(collection))).length
          : collection._count.games,
        createdAt: collection.createdAt,
        updatedAt: collection.updatedAt,
      },
    });
  },
  "Collection not found"
);

/**
 * DELETE /api/collections/[id]
 * Delete a collection (does not delete games, just the association)
 */
export const DELETE = apiRoute(
  "Failed to delete collection",
  async (request: NextRequest, { params }: RouteParams) => {
    const { id } = await params;

    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    // Check collection exists
    const existing = await prisma.collection.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    if (existing.isPrimary) {
      return NextResponse.json(
        { error: "The primary collection cannot be deleted" },
        { status: 400 }
      );
    }

    assertUnlocked(existing, "delete it");

    // Delete collection (cascades to CollectionGame entries)
    await prisma.collection.delete({ where: { id } });

    return NextResponse.json({ success: true });
  },
  "Collection not found"
);
