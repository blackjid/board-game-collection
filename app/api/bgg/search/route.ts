import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getPrimaryCollection } from "@/lib/collections";
import { OWNED } from "@/lib/ownership";
import { BggError, bggErrorStatus } from "@/lib/bgg/errors";
import { denyUnlessUser } from "@/lib/api-auth";
import { searchBggGames, type BggSearchPage } from "@/lib/bgg-search";
import { parseJsonArray } from "@/lib/json-array";

interface BggSearchResultWithCollection {
  id: string;
  name: string;
  yearPublished: number | null;
  thumbnail: string | null;
  isInMainCollection: boolean;
  isExpansion: boolean;
  designers: string[];
}

/**
 * GET /api/bgg/search?q=<query>[&designer=<name>][&offset=<n>]
 * Search BoardGameGeek by name, or by name and designer. `more` holds the
 * parameters of the next page, null on the last one.
 */
export async function GET(request: NextRequest) {
  // Spends our BGG API token
  const denied = await denyUnlessUser();
  if (denied) return denied;

  const searchParams = request.nextUrl.searchParams;
  const query = searchParams.get("q");

  if (query && query.length > 100) {
    return NextResponse.json(
      { error: "Search query must be at most 100 characters" },
      { status: 400 }
    );
  }

  if (!query || query.trim().length < 2) {
    return NextResponse.json(
      { error: "Search query must be at least 2 characters" },
      { status: 400 }
    );
  }

  const designer = searchParams.get("designer")?.trim() ?? "";
  const offset = Number(searchParams.get("offset") ?? 0);
  if (designer.length > 100 || !Number.isInteger(offset) || offset < 0) {
    return NextResponse.json({ error: "Invalid search" }, { status: 400 });
  }

  try {
    let found: BggSearchPage = { games: [], more: null };
    let bggError: BggError | null = null;
    try {
      found = await searchBggGames({ q: query.trim(), designer, offset, signal: request.signal });
    } catch (error) {
      // Another search took its place: nobody reads this answer
      if (request.signal.aborted) return new NextResponse(null, { status: 499 });
      if (!(error instanceof BggError)) throw error;
      console.error("BGG search failed:", error.message);
      bggError = error;
    }

    // A later page has nothing local to fall back on
    if (bggError && offset > 0) {
      return NextResponse.json(
        { error: bggError.message, code: bggError.code },
        { status: bggErrorStatus(bggError.code) }
      );
    }

    // If still no results, return games from our own database that match
    if (found.games.length === 0 && offset === 0) {
      const localGames = await prisma.game.findMany({
        where: {
          name: { contains: query },
        },
        include: {
          collections: {
            where: OWNED,
            include: {
              collection: {
                select: { isPrimary: true },
              },
            },
          },
        },
        take: 15,
        orderBy: { rating: "desc" },
      });

      const results: BggSearchResultWithCollection[] = localGames.map((game) => ({
        id: game.id,
        name: game.name,
        yearPublished: game.yearPublished,
        thumbnail: game.selectedThumbnail || game.thumbnail || game.image,
        isInMainCollection: game.collections.some((cg) => cg.collection.isPrimary),
        isExpansion: game.isExpansion,
        designers: parseJsonArray(game.designers),
      }));

      // Nothing local to show either: report why BGG failed
      if (bggError && results.length === 0) {
        return NextResponse.json(
          { error: bggError.message, code: bggError.code },
          { status: bggErrorStatus(bggError.code) }
        );
      }

      return NextResponse.json({ results, more: found.more, ...(bggError && { code: bggError.code }) });
    }

    // Get IDs of games from search results
    const gameIds = found.games.map((item) => item.id);

    // Get primary collection
    const primaryCollection = await getPrimaryCollection({ select: { id: true } });

    // Find which games are in the primary collection
    const mainCollectionIds = new Set<string>();
    if (primaryCollection) {
      const existingLinks = await prisma.collectionGame.findMany({
        where: {
          collectionId: primaryCollection.id,
          gameId: { in: gameIds },
          ...OWNED,
        },
        select: { gameId: true },
      });
      existingLinks.forEach((link) => mainCollectionIds.add(link.gameId));
    }

    // Map search results to include collection status
    const results: BggSearchResultWithCollection[] = found.games.map((item) => ({
      id: item.id,
      name: item.name,
      yearPublished: item.yearPublished,
      thumbnail: item.thumbnail,
      isInMainCollection: mainCollectionIds.has(item.id),
      isExpansion: item.isExpansion,
      designers: item.designers,
    }));

    return NextResponse.json({ results, more: found.more });
  } catch (error) {
    console.error("BGG search failed:", error);
    return NextResponse.json(
      { error: "Failed to search BoardGameGeek" },
      { status: 500 }
    );
  }
}
