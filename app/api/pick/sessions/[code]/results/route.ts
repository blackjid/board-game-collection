import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parseJsonArray } from "@/lib/json-array";
import { errorResponse } from "@/lib/api-route";
import { computeResults, closeExpiredTie, countVoters, readFinalResults, tieBreakInfo, type GameVoteResult } from "@/lib/pick-sessions";
import type { Game, PickSessionPlayer } from "@prisma/client";

interface Params {
  params: Promise<{ code: string }>;
}

type GameMetadata = { name: string; image: string | null; rating: number | null };

/**
 * Full game result with vote data AND game metadata (for API response)
 */
interface GameResult {
  id: string;
  name: string;
  image: string | null;
  rating: number | null;
  likes: number;
  picks: number;
  skips: number;
  likedBy: string[];
  pickedBy: string[];
  isUnanimous: boolean;
}

/**
 * Hydrate vote results with fresh game metadata from the database.
 */
function hydrateResults(
  voteResults: GameVoteResult[],
  gameMap: Map<string, { name: string; image: string | null; rating: number | null }>
): GameResult[] {
  return voteResults.map((vote) => {
    const game = gameMap.get(vote.id);
    return {
      ...vote,
      name: game?.name || "Unknown Game",
      image: game?.image || null,
      rating: game?.rating || null,
    };
  });
}

/**
 * GET /api/pick/sessions/[code]/results
 * Results of a finished session (409 while it is active).
 *
 * The vote order is persisted when the session ends, so ties never reshuffle;
 * game metadata (name/image/rating) is fetched fresh to avoid stale data.
 */
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { code } = await params;

    const session = await prisma.pickSession.findUnique({
      where: { code: code.toUpperCase() },
      include: {
        players: true,
        votes: true,
      },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    if (session.status === "active") {
      return NextResponse.json(
        { error: "Results are available when the session ends" },
        { status: 409 }
      );
    }

    const gameIds = parseJsonArray(session.gameIdsJson);
    // Sessions without persisted results (solo history) are computed here
    let results = session.finalResultsJson !== null
      ? readFinalResults(session.finalResultsJson)
      : computeResults(gameIds, session.players, session.votes);
    if (results.tieBreak && !results.tieBreak.winnerId) {
      results = await closeExpiredTie(session.id);
    }

    const games = await prisma.game.findMany({
      where: {
        id: { in: [...results.unanimousMatches, ...results.rankedResults].map((r) => r.id) },
      },
      select: { id: true, name: true, selectedThumbnail: true, image: true, thumbnail: true, rating: true },
    });
    const gameMap = new Map<string, GameMetadata>(
      games.map((g: Pick<Game, "id" | "name" | "selectedThumbnail" | "image" | "thumbnail" | "rating">) => [g.id, {
        name: g.name,
        image: g.selectedThumbnail || g.image || g.thumbnail,
        rating: g.rating,
      }])
    );

    const unanimousMatches = hydrateResults(results.unanimousMatches, gameMap);

    return NextResponse.json({
      session: {
        code: session.code,
        hostName: session.hostName,
        status: session.status,
        totalGames: gameIds.length,
        totalPlayers: session.players.length,
        totalVoters: countVoters(session.votes),
      },
      players: session.players.map((p: PickSessionPlayer) => ({
        id: p.id,
        name: p.name,
        isHost: p.isHost,
        status: p.status,
      })),
      unanimousMatches,
      rankedResults: hydrateResults(results.rankedResults, gameMap),
      hasUnanimousMatch: unanimousMatches.length > 0,
      // Solo history and sessions never finished have no stored results to vote on
      tieBreak: session.finalResultsJson !== null ? tieBreakInfo(session, results) : null,
    });
  } catch (error) {
    return errorResponse(error, "Failed to fetch results");
  }
}
