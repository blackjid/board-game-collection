import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { denyUnlessUser } from "@/lib/api-auth";
import { createGamePlay, getGamePlaysPage, logPlayOnce } from "@/lib/plays";
import type { CreateGamePlayInput } from "@/types/play";
import { AuthError } from "@/lib/http-error";
import { apiRoute, errorResponse, intParam, isText, readJson } from "@/lib/api-route";
import { checkPlayInput } from "@/lib/play-input";

/**
 * GET /api/plays
 * List game plays with optional filters
 * Query params: gameId, userId, playerId, limit (1-100), cursor (a previous nextCursor)
 */
export const GET = apiRoute(
  "Failed to list plays",
  async (request: NextRequest) => {
    const denied = await denyUnlessUser();
    if (denied) return denied;

    const searchParams = request.nextUrl.searchParams;
    const gameId = searchParams.get("gameId") || undefined;
    const userId = searchParams.get("userId") || undefined;
    const playerId = searchParams.get("playerId") || undefined;
    const cursor = searchParams.get("cursor") || undefined;
    const limit = intParam(searchParams, "limit", { min: 1, max: 100, fallback: 100 });

    const { items: plays, nextCursor, total } = await getGamePlaysPage({
      gameId,
      userId,
      playerId,
      cursor,
      limit,
    });

    return NextResponse.json({ plays, nextCursor, total });
  }
);

/**
 * POST /api/plays
 * Create a new game play record
 * Body: CreateGamePlayInput
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await readJson<CreateGamePlayInput>(request);
    checkPlayInput(body as unknown as Record<string, unknown>);

    // Someone else signed in since the page was opened
    if (body.loggedBy && body.loggedBy !== user.id) throw new AuthError("Unauthorized");

    // Validation
    if (!isText(body.gameId, 64) || !body.gameId) {
      return NextResponse.json(
        { error: "gameId is required" },
        { status: 400 }
      );
    }

    if (!body.players || !Array.isArray(body.players) || body.players.length === 0) {
      return NextResponse.json(
        { error: "At least one player is required" },
        { status: 400 }
      );
    }

    // Validate players
    for (const player of body.players) {
      if (!player.name || player.name.trim() === "") {
        return NextResponse.json(
          { error: "All players must have a name" },
          { status: 400 }
        );
      }
    }

    // Validate duration if provided
    if (body.duration !== undefined && body.duration !== null) {
      if (body.duration < 0) {
        return NextResponse.json(
          { error: "Duration must be a positive number" },
          { status: 400 }
        );
      }
    }

    if (body.clientId) {
      const { play, repeated } = await logPlayOnce(user.id, { ...body, clientId: body.clientId });
      return NextResponse.json({ play, repeated }, { status: repeated ? 200 : 201 });
    }
    const play = await createGamePlay(user.id, body);

    return NextResponse.json({ play }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "Invalid date") {
      return NextResponse.json(
        { error: "Invalid date" },
        { status: 400 }
      );
    }

    return errorResponse(error, "Failed to create play");
  }
}
