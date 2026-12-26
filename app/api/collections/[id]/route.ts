import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { generateUniqueSlug } from "@/lib/slug";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { getCurrentUser } from "@/lib/auth";
import {
  canViewCollection,
  contributorAccess,
  redactContributors,
} from "@/lib/visibility";

interface RouteParams {
  params: Promise<{ id: string }>;
}

function parseJsonArray(json: string | null): string[] {
  if (!json) return [];
  try {
    return JSON.parse(json);
  } catch {
    return [];
  }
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
          orderBy: { addedAt: "desc" },
        },
      },
    });

    // Get primary collection's game IDs for ownership indicator
    // (only needed for non-primary collections)
    let primaryGameIds: Set<string> = new Set();
    if (collection && !collection.isPrimary) {
      const primaryCollection = await prisma.collection.findFirst({
        where: { isPrimary: true },
        select: {
          games: {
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

    // Transform games to include parsed JSON fields
    const games = collection.games.map((cg) => ({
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
      categories: parseJsonArray(cg.game.categories),
      mechanics: parseJsonArray(cg.game.mechanics),
      componentImages: parseJsonArray(cg.game.componentImages),
      availableImages: parseJsonArray(cg.game.availableImages),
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
        shareToken: user?.role === "admin" ? collection.shareToken : undefined, // Admins only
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
 * Update collection name/description
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;

  try {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;

    const body = await request.json();
    const { name, description, isPublic } = body;

    // Validate that at least one field is being updated
    if (name === undefined && description === undefined && isPublic === undefined) {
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

    // Build update data
    const updateData: { name?: string; slug?: string; description?: string | null; isPublic?: boolean } = {};
    if (name !== undefined) {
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
      updateData.description = description?.trim() || null;
    }
    if (isPublic !== undefined) {
      updateData.isPublic = isPublic === true;
    }

    const collection = await prisma.collection.update({
      where: { id },
      data: updateData,
      include: {
        _count: { select: { games: true } },
      },
    });

    return NextResponse.json({
      collection: {
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        description: collection.description,
        isPublic: collection.isPublic,
        gameCount: collection._count.games,
        createdAt: collection.createdAt,
        updatedAt: collection.updatedAt,
      },
    });
  } catch (error) {
    console.error("Failed to update collection:", error);
    return NextResponse.json(
      { error: "Failed to update collection" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/collections/[id]
 * Delete a collection (does not delete games, just the association)
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;

  try {
    const denied = await denyUnlessAdmin();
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

    // Delete collection (cascades to CollectionGame entries)
    await prisma.collection.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete collection:", error);
    return NextResponse.json(
      { error: "Failed to delete collection" },
      { status: 500 }
    );
  }
}
