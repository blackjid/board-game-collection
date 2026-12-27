import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parseJsonArray } from "@/lib/json-array";
import { getCurrentUser } from "@/lib/auth";
import { findMember, getSnapshot, orderForPlayer, playerVotes, readSessionFilters } from "@/lib/pick-sessions";
import { pickReasons, type PickGame } from "@/lib/picker";
import { toSessionGame, transformGame } from "@/lib/game-data";
import { withLastPlayed } from "@/lib/play-summary";
import { readSecrets } from "../http";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * GET /api/pick/sessions/[code]
 * Get session info, players, and games for the session. `me` is the caller's
 * own player (or null); `?playerId=` picks one when a browser holds several.
 * A player gets the games in an order of their own, the same on every load.
 */
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { code } = await params;

    const session = await prisma.pickSession.findUnique({
      where: { code: code.toUpperCase() },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    // Parse the game IDs and fetch game data
    const gameIds = parseJsonArray(session.gameIdsJson);
    const games = await prisma.game.findMany({
      where: {
        id: { in: gameIds },
      },
    });

    const gamesById = new Map(games.map((game) => [game.id, toSessionGame(transformGame(game))]));

    const secrets = readSecrets(request, code);
    const hint = request.nextUrl.searchParams.get("playerId") ?? undefined;
    const member =
      (hint && (await findMember(code, secrets, hint))) ||
      (await findMember(code, secrets));

    // Maintain the order from gameIds
    const stored = gameIds
      .map((id) => gamesById.get(id))
      .filter((g) => g !== undefined);

    const filters = readSessionFilters(session.filtersJson);
    // Play history is private: only signed-in viewers see what it says
    const known: PickGame[] = (await getCurrentUser()) ? await withLastPlayed(stored) : stored;
    const withReasons = known.map((game) => ({
      ...game,
      reasons: pickReasons(game, filters.players ?? null),
    }));
    const orderedGames = member
      ? orderForPlayer(withReasons, member.playerId, filters)
      : withReasons;

    return NextResponse.json({
      session: {
        id: session.id,
        code: session.code,
        hostName: session.hostName,
        status: session.status,
        filters,
        createdAt: session.createdAt,
        startedAt: session.startedAt,
        completedAt: session.completedAt,
      },
      players: (await getSnapshot(code)).players,
      me: member && {
        playerId: member.playerId,
        ...(await playerVotes(member.playerId)),
      },
      games: orderedGames,
    });
  } catch (error) {
    console.error("Error fetching session:", error);
    return NextResponse.json(
      { error: "Failed to fetch session" },
      { status: 500 }
    );
  }
}
