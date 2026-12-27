import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { findMember, getSnapshot, orderForPlayer, playerVotes } from "@/lib/pick-sessions";
import { pickReasons, type Filters, type PickGame } from "@/lib/picker";
import { playerCounts } from "@/lib/player-count";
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
    const gameIds: string[] = JSON.parse(session.gameIdsJson);
    const games = await prisma.game.findMany({
      where: {
        id: { in: gameIds },
      },
    });

    // Parse JSON fields in games
    const parsedGames = games.map((game) => ({
      id: game.id,
      name: game.name,
      yearPublished: game.yearPublished,
      image: game.selectedThumbnail || game.image || game.thumbnail,
      description: game.description,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      minPlaytime: game.minPlaytime,
      maxPlaytime: game.maxPlaytime,
      rating: game.rating,
      minAge: game.minAge,
      isExpansion: game.isExpansion,
      categories: game.categories ? JSON.parse(game.categories) : [],
      mechanics: game.mechanics ? JSON.parse(game.mechanics) : [],
      weight: game.weight,
      playerCounts: playerCounts(game.playerCountPoll),
    }));

    const secrets = readSecrets(request, code);
    const hint = request.nextUrl.searchParams.get("playerId") ?? undefined;
    const member =
      (hint && (await findMember(code, secrets, hint))) ||
      (await findMember(code, secrets));

    // Maintain the order from gameIds
    const stored = gameIds
      .map((id) => parsedGames.find((g) => g.id === id))
      .filter((g) => g !== undefined);

    const filters: Partial<Filters> = JSON.parse(session.filtersJson);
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
