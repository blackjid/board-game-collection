import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, intParam, isText, readJson } from "@/lib/api-route";

interface SessionWithDetails {
  id: string;
  code: string;
  type: string;
  hostName: string;
  status: string;
  createdAt: Date;
  completedAt: Date | null;
  winnerGameId: string | null;
  winnerGame: {
    id: string;
    name: string;
    image: string | null;
  } | null;
  playerCount: number;
  gameCount: number;
  voteCount: number;
}

/**
 * GET /api/pick/sessions/admin
 * List all pick sessions (admin only)
 */
export const GET = apiRoute(
  "Failed to list sessions",
  async (request: NextRequest) => {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;

    const searchParams = request.nextUrl.searchParams;
    const type = searchParams.get("type"); // "solo" | "collaborative" | null (all)
    const status = searchParams.get("status"); // "active" | "completed" | "cancelled" | null (all)
    const limit = intParam(searchParams, "limit", { min: 1, max: 200, fallback: 50 });
    const offset = intParam(searchParams, "offset", { max: 1_000_000, fallback: 0 });

    // Build where clause
    const where: Record<string, unknown> = {};
    if (type) where.type = type;
    if (status) where.status = status;

    // Get total count for pagination
    const totalCount = await prisma.pickSession.count({ where });

    // Fetch sessions with related data
    const sessions = await prisma.pickSession.findMany({
      where,
      include: {
        players: { select: { id: true } },
        votes: { select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    });

    // Get winner game details for sessions with winners
    const winnerGameIds = sessions
      .filter((s) => s.winnerGameId)
      .map((s) => s.winnerGameId as string);

    const winnerGames = await prisma.game.findMany({
      where: { id: { in: winnerGameIds } },
      select: {
        id: true,
        name: true,
        selectedThumbnail: true,
        image: true,
        thumbnail: true,
      },
    });

    const gameMap = new Map(
      winnerGames.map((g) => [
        g.id,
        {
          id: g.id,
          name: g.name,
          image: g.selectedThumbnail || g.image || g.thumbnail,
        },
      ])
    );

    // Transform to response format
    const sessionList: SessionWithDetails[] = sessions.map((session) => {
      const gameIds: string[] = JSON.parse(session.gameIdsJson);
      return {
        id: session.id,
        code: session.code,
        type: session.type,
        hostName: session.hostName,
        status: session.status,
        createdAt: session.createdAt,
        completedAt: session.completedAt,
        winnerGameId: session.winnerGameId,
        winnerGame: session.winnerGameId
          ? gameMap.get(session.winnerGameId) || null
          : null,
        playerCount: session.players.length,
        gameCount: gameIds.length,
        voteCount: session.votes.length,
      };
    });

    return NextResponse.json({
      sessions: sessionList,
      pagination: {
        total: totalCount,
        limit,
        offset,
        hasMore: offset + sessions.length < totalCount,
      },
    });
  }
);

/**
 * DELETE /api/pick/sessions/admin
 * Delete one or more sessions (admin only)
 */
export const DELETE = apiRoute(
  "Failed to delete sessions",
  async (request: NextRequest) => {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;

    const { sessionIds } = await readJson<{ sessionIds: string[] }>(request);

    if (!sessionIds || !Array.isArray(sessionIds) || sessionIds.length === 0 ||
      sessionIds.length > 1000 || !sessionIds.every((id) => isText(id, 64))) {
      return NextResponse.json(
        { error: "Missing or invalid sessionIds array" },
        { status: 400 }
      );
    }

    // Delete sessions (cascades to players and votes)
    const result = await prisma.pickSession.deleteMany({
      where: { id: { in: sessionIds } },
    });

    return NextResponse.json({
      success: true,
      deletedCount: result.count,
    });
  }
);
