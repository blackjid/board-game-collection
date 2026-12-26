import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canViewCollection } from "@/lib/visibility";
import { getCollectionBySlug } from "@/lib/games";
import { withLastPlayed } from "@/lib/play-summary";
import type { PlayerCounts } from "@/lib/player-count";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

interface GameData {
  id: string;
  name: string;
  yearPublished: number | null;
  image: string | null;
  thumbnail: string | null;
  selectedThumbnail: string | null;
  description: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  rating: number | null;
  minAge: number | null;
  isExpansion: boolean;
  categories: string[];
  mechanics: string[];
  componentImages: string[];
  availableImages: string[];
  weight: number | null;
  playerCounts: PlayerCounts | null;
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
    if (!collection || !canViewCollection(collection, user, token)) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    // Automatic lists compute their games, so don't read stored rows here.
    // Only scraped games (with details) are returned.
    const list = await getCollectionBySlug(slug);
    const games: GameData[] = (list?.games ?? []).map((game) => ({
      id: game.id,
      name: game.name,
      yearPublished: game.yearPublished,
      image: game.selectedThumbnail || game.image || game.thumbnail,
      thumbnail: game.thumbnail,
      selectedThumbnail: game.selectedThumbnail,
      description: game.description,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      minPlaytime: game.minPlaytime,
      maxPlaytime: game.maxPlaytime,
      rating: game.rating,
      minAge: game.minAge,
      isExpansion: game.isExpansion,
      categories: game.categories,
      mechanics: game.mechanics,
      componentImages: game.componentImages,
      availableImages: game.availableImages,
      weight: game.weight,
      playerCounts: game.playerCounts,
    }));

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
