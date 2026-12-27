import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getPrimaryCollection } from "@/lib/collections";
import { OWNED } from "@/lib/ownership";
import { getBggClient } from "@/lib/bgg";
import { BggError, bggErrorStatus } from "@/lib/bgg/errors";
import { denyUnlessUser } from "@/lib/api-auth";
import { bggSearchCache, type BggSearchHit } from "@/lib/bgg-search-cache";

interface BggSearchResultWithCollection {
  id: string;
  name: string;
  yearPublished: number | null;
  thumbnail: string | null;
  isInMainCollection: boolean;
  isExpansion: boolean;
}

interface GeekdoSearchItem {
  objectid: string;
  name: string;
  yearpublished?: string;
  subtype?: string;
  thumbnail?: string;
}

interface GeekdoSearchResponse {
  items?: GeekdoSearchItem[];
}

/**
 * GET /api/bgg/search?q=<query>
 * Search BoardGameGeek for games by name
 * Uses Geekdo JSON API for better search accuracy, falls back to XML API v2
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

  if (!query || query.length < 2) {
    return NextResponse.json(
      { error: "Search query must be at least 2 characters" },
      { status: 400 }
    );
  }

  try {
    const client = getBggClient();
    const cacheKey = query.trim().toLowerCase();
    const cached = bggSearchCache.get(cacheKey);
    let searchResults: BggSearchHit[] = cached ?? [];
    // A result without its thumbnails is worth asking for again
    let complete = true;

    // Try Geekdo autocomplete API first (more accurate search)
    if (!cached) try {
      const geekdoUrl = `https://boardgamegeek.com/search/boardgame?q=${encodeURIComponent(query)}&showcount=15`;
      // In the same queue as every other BGG request
      const data = await client.urgentRequest(async () => {
        const response = await fetch(geekdoUrl, {
          headers: {
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(4_000),
        });
        return response.ok ? ((await response.json()) as GeekdoSearchResponse) : null;
      }, 4_000);

      if (data) {
        const items = data.items || [];
        
        if (items.length > 0) {
          // Get game IDs and fetch full details from XML API for thumbnails
          const gameIds = items.map((item) => item.objectid);
          // Only used for thumbnails, so keep the results if this fails
          const details = await client.getGamesDetails(gameIds, { timeoutMs: 5_000, urgent: true }).catch((error) => {
            console.log("[Search] Thumbnails unavailable:", error);
            complete = false;
            return [];
          });
          const detailsMap = new Map(details.map((d) => [d.id, d]));

          searchResults = items.map((item) => {
            const detail = detailsMap.get(item.objectid);
            return {
              id: item.objectid,
              name: item.name,
              // BGG uses 0 for an unknown year
              yearPublished: parseInt(item.yearpublished ?? "", 10) || null,
              thumbnail: detail?.thumbnail || item.thumbnail || null,
              isExpansion: item.subtype === "boardgameexpansion",
            };
          });
        }
      }
    } catch (error) {
      console.log("[Search] Geekdo API failed, falling back to XML API:", error);
    }

    // Fallback to XML API v2 search if Geekdo API fails or returns no results
    let bggError: BggError | null = null;
    if (!cached && searchResults.length === 0) {
      try {
        searchResults = await client.search(query, 15);
      } catch (error) {
        if (!(error instanceof BggError)) throw error;
        console.error("BGG search failed:", error.message);
        bggError = error;
      }
    }

    // An empty or picture-less answer is often a passing BGG problem: ask again
    if (!cached && complete && searchResults.some((r) => r.thumbnail)) {
      bggSearchCache.set(cacheKey, searchResults);
    }

    // If still no results, return games from our own database that match
    if (searchResults.length === 0) {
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
      }));

      // Nothing local to show either: report why BGG failed
      if (bggError && results.length === 0) {
        return NextResponse.json(
          { error: bggError.message, code: bggError.code },
          { status: bggErrorStatus(bggError.code) }
        );
      }

      return NextResponse.json({ results, ...(bggError && { code: bggError.code }) });
    }

    // Get IDs of games from search results
    const gameIds = searchResults.map((item) => item.id);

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
    const results: BggSearchResultWithCollection[] = searchResults.map((item) => ({
      id: item.id,
      name: item.name,
      yearPublished: item.yearPublished,
      thumbnail: item.thumbnail,
      isInMainCollection: mainCollectionIds.has(item.id),
      isExpansion: item.isExpansion,
    }));

    return NextResponse.json({ results });
  } catch (error) {
    console.error("BGG search failed:", error);
    return NextResponse.json(
      { error: "Failed to search BoardGameGeek" },
      { status: 500 }
    );
  }
}
