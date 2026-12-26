import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { chunk } from "@/lib/chunk";
import { enqueueScrape } from "@/lib/scrape-queue";
import type { Prisma } from "@prisma/client";
import { denyUnlessUser } from "@/lib/api-auth";
import { getCurrentUser } from "@/lib/auth";
import { getVisibility } from "@/lib/visibility";
import { apiRoute, check, isText, readJson } from "@/lib/api-route";
import { isBggId } from "@/lib/game-id";
import { OWNED } from "@/lib/ownership";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const activeOnly = searchParams.get("active") === "true";
  const scrapedOnly = searchParams.get("scraped") === "true";

  // Get the primary collection ID to determine "active" status
  const primaryCollection = await prisma.collection.findFirst({
    where: { isPrimary: true },
    select: { id: true },
  });
  const primaryCollectionId = primaryCollection?.id;

  // Get all games in the primary collection
  const primaryCollectionGames = primaryCollectionId
    ? await prisma.collectionGame.findMany({
        where: { collectionId: primaryCollectionId, ...OWNED },
        select: { gameId: true },
      })
    : [];
  const primaryGameIds = new Set(primaryCollectionGames.map((cg) => cg.gameId));

  // null for logged-in users; anonymous viewers only learn of visible games
  const visibility = await getVisibility(await getCurrentUser());

  let games;

  if (activeOnly) {
    // Get games that are in the primary collection
    if (!primaryCollectionId) {
      return NextResponse.json({ games: [] });
    }

    // A relation filter, not a list of ids: with orderBy, a long `in` exceeds
    // SQLite's parameter limit
    games = await prisma.game.findMany({
      where: {
        collections: { some: { collectionId: primaryCollectionId, ...OWNED } },
        ...(scrapedOnly ? { lastScraped: { not: null } } : {}),
      },
      orderBy: { name: "asc" },
    });
  } else {
    const where: Prisma.GameWhereInput = {};
    if (scrapedOnly) {
      where.lastScraped = { not: null };
    }
    if (visibility) {
      where.id = { in: [...visibility.ownedIds] };
    }
    games = await prisma.game.findMany({
      where,
      orderBy: { name: "asc" },
    });
  }

  // Fetch "expands" relationships for expansion games
  const expansionGameIds = games.filter(g => g.isExpansion).map(g => g.id);
  // In chunks: with a second condition, a long `in` exceeds SQLite's limit
  const expandsRelations = (
    await Promise.all(
      chunk(expansionGameIds).map((ids) =>
        prisma.gameRelationship.findMany({
          where: {
            fromGameId: { in: ids },
            type: "expands",
          },
          include: {
            toGame: {
              select: { id: true, name: true, thumbnail: true, selectedThumbnail: true, image: true },
            },
          },
        })
      )
    )
  ).flat();

  // Build a map of gameId -> array of base games it expands
  const expandsGamesMap = new Map<string, typeof expandsRelations[number]["toGame"][]>();
  for (const relation of expandsRelations) {
    if (visibility && !visibility.ownedIds.has(relation.toGame.id)) continue;
    if (!expandsGamesMap.has(relation.fromGameId)) {
      expandsGamesMap.set(relation.fromGameId, []);
    }
    expandsGamesMap.get(relation.fromGameId)!.push(relation.toGame);
  }

  // Parse JSON fields for response
  const parsedGames = games.map((game) => {
    // Get base games from map if this is an expansion
    const baseGamesData = expandsGamesMap.get(game.id) || [];
    const expandsGames = baseGamesData.map(bg => ({
      id: bg.id,
      name: bg.name,
      thumbnail: bg.selectedThumbnail || bg.thumbnail || bg.image,
      inCollection: visibility ? visibility.ownedIds.has(bg.id) : primaryGameIds.has(bg.id),
    }));

    return {
      ...game,
      isActive: primaryGameIds.has(game.id), // Active if in primary collection
      categories: game.categories ? JSON.parse(game.categories) : [],
      mechanics: game.mechanics ? JSON.parse(game.mechanics) : [],
      availableImages: game.availableImages ? JSON.parse(game.availableImages) : [],
      componentImages: game.componentImages ? JSON.parse(game.componentImages) : [],
      expandsGames,
      requiredGames: [], // TODO: Populate when "requires" relationships are scraped
      expansions: [],
      requiredBy: [],
    };
  });

  return NextResponse.json({ games: parsedGames });
}

/**
 * POST /api/games
 * Create a game if it doesn't exist (for BGG search results)
 * Body: { gameId, name, yearPublished?, isExpansion? }
 * Returns: { game, wasCreated, queuedForScraping }
 */
export const POST = apiRoute(
  "Failed to create game",
  async (request: NextRequest) => {
    const denied = await denyUnlessUser();
    if (denied) return denied;

    const body = await readJson(request);
    const { gameId, name, yearPublished, isExpansion } = body;

    // Validation
    if (!gameId) {
      return NextResponse.json(
        { error: "gameId is required" },
        { status: 400 }
      );
    }

    if (!name) {
      return NextResponse.json(
        { error: "name is required" },
        { status: 400 }
      );
    }

    check(isText(gameId, 64), "gameId must be a string");
    check(isText(name, 300), "name must be at most 300 characters");
    check(yearPublished == null || Number.isInteger(yearPublished), "Invalid yearPublished");
    check(isExpansion === undefined || typeof isExpansion === "boolean", "Invalid isExpansion");

    // Check if game already exists
    let game = await prisma.game.findUnique({ where: { id: gameId } });
    let wasCreated = false;
    let queuedForScraping = false;

    if (!game) {
      check(isBggId(gameId), "gameId must be a BoardGameGeek id (digits only)");

      // Create the game
      game = await prisma.game.create({
        data: {
          id: gameId,
          name,
          yearPublished: (yearPublished as number) ?? null,
          isExpansion: (isExpansion as boolean) ?? false,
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

    return NextResponse.json({
      game: {
        id: game.id,
        name: game.name,
        yearPublished: game.yearPublished,
        thumbnail: game.selectedThumbnail || game.thumbnail || game.image,
        isExpansion: game.isExpansion,
        lastScraped: game.lastScraped,
      },
      wasCreated,
      queuedForScraping,
    });
  }
);
