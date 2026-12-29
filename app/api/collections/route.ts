import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { OWNED } from "@/lib/ownership";
import { generateUniqueSlug } from "@/lib/slug";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { canManageCollection, canShareCollection } from "@/lib/roles";
import { getCurrentUser } from "@/lib/auth";
import { canViewCollection } from "@/lib/visibility";
import { smartListResolver, storedRule } from "@/lib/smart-lists";
import { parseRule, ruleColumns } from "@/lib/smart-list-rules";
import { apiRoute, check, checkLength, isOptionalText, readJson } from "@/lib/api-route";

/**
 * GET /api/collections
 * List the collections the caller may view
 */
export const GET = apiRoute(
  "Failed to list collections",
  async () => {
    const collections = await prisma.collection.findMany({
      include: {
        games: {
          include: {
            game: {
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
          where: OWNED,
          orderBy: { addedAt: "desc" },
        },
        _count: {
          select: { games: { where: OWNED } },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    const user = await getCurrentUser();
    const visible = collections.filter((c) => canViewCollection(c, user));

    // Transform to include game count and preview images
    const resolve = smartListResolver();
    const result = await Promise.all(visible.map(async (collection) => {
      const games = collection.type === "automatic"
        ? await resolve(storedRule(collection))
        : collection.games.map((cg) => cg.game);
      return {
      id: collection.id,
      name: collection.name,
      slug: collection.slug,
      description: collection.description,
      type: collection.type,
      isPrimary: collection.isPrimary,
      isPublic: collection.isPublic,
      isLocked: canManageCollection(user) ? collection.isLocked : undefined,
      isWishlist: collection.isWishlist,
      shareToken: canShareCollection(user, collection) ? collection.shareToken : undefined,
      gameCount: collection.type === "automatic" ? games.length : collection._count.games,
      createdAt: user ? collection.createdAt : undefined,
      updatedAt: user ? collection.updatedAt : undefined,
      // Preview: first 4 game thumbnails
      previewImages: games
        .slice(0, 4)
        .map((game) => game.selectedThumbnail || game.thumbnail || game.image)
        .filter(Boolean),
      };
    }));

    return NextResponse.json({ collections: result });
  }
);

/**
 * POST /api/collections
 * Create a new custom collection; with `rule: { type, config }`, a smart list
 */
export const POST = apiRoute(
  "Failed to create collection",
  async (request: NextRequest) => {
    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    const body = await readJson(request);
    const { name, description, isPublic, isWishlist } = body;

    checkLength(name, "Name", 100);
    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Collection name is required" },
        { status: 400 }
      );
    }

    check(isOptionalText(description, 2000), "Description must be at most 2000 characters");

    // Without a rule the list's games are chosen by hand
    const rule = body.rule == null ? null : parseRule(body.rule);

    check(isWishlist === undefined || typeof isWishlist === "boolean", "isWishlist must be true or false");
    check(!rule || !isWishlist, "A smart list cannot be a wishlist");

    // Generate a unique slug from the name
    const slug = await generateUniqueSlug(name.trim());

    const collection = await prisma.collection.create({
      data: {
        name: name.trim(),
        slug,
        description: description?.trim() || null,
        isPublic: isPublic === true,
        isWishlist: isWishlist === true,
        ...(rule && { type: "automatic", ...ruleColumns(rule) }),
      },
    });

    return NextResponse.json({
      collection: {
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        description: collection.description,
        isPublic: collection.isPublic,
        shareToken: collection.shareToken,
        gameCount: (await smartListResolver()(rule)).length,
        createdAt: collection.createdAt,
        updatedAt: collection.updatedAt,
        previewImages: [],
      },
    });
  }
);
