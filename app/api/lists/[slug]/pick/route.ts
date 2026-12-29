import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canViewCollection } from "@/lib/visibility";
import { getCollectionBySlug } from "@/lib/collections";
import { withoutLent } from "@/lib/loans";
import { withLastPlayed } from "@/lib/play-summary";
import { toPickerGame } from "@/lib/game-data";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

/**
 * GET /api/lists/[slug]/pick
 * Get collection data formatted for the picker, accessed by slug
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { slug } = await params;

  try {
    const collection = await prisma.collection.findUnique({
      where: { slug },
    });

    // 404 for private lists too, so slugs cannot be probed
    const token = request.nextUrl.searchParams.get("token");
    const user = await getCurrentUser();
    // Nor is there anything to play on a wishlist
    if (!collection || collection.isWishlist || !canViewCollection(collection, user, token)) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    // Automatic lists compute their games, so don't read stored rows here.
    // Only scraped games (with details) are returned.
    const list = await getCollectionBySlug(slug);
    const games = (await withoutLent(list?.games ?? [])).map(toPickerGame);

    return NextResponse.json({
      collectionId: collection.id,
      collectionSlug: collection.slug,
      collectionName: collection.name,
      // Play history is private
      games: user ? await withLastPlayed(games) : games,
    });
  } catch (error) {
    console.error("Failed to get collection for picker:", error);
    return NextResponse.json(
      { error: "Failed to get collection" },
      { status: 500 }
    );
  }
}
