import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, castVote, DECISIONS } from "@/lib/pick-sessions";
import { pickErrorResponse, readSecrets } from "../../http";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/vote
 * Submit a vote (swipe) for a game. The server tracks progress and ends the
 * session when everyone is done.
 */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { code } = await params;
    const body = await request.json().catch(() => null);
    const { playerId, gameId, decision } = body ?? {};

    if (typeof gameId !== "string" || !DECISIONS.includes(decision)) {
      return NextResponse.json(
        { error: "Missing or invalid fields: gameId, decision" },
        { status: 400 }
      );
    }

    await castVote(code, readSecrets(request, code), {
      playerId: typeof playerId === "string" ? playerId : undefined,
      gameId,
      decision,
    });
    return NextResponse.json({ success: true, session: await broadcastSession(code) });
  } catch (error) {
    return pickErrorResponse(error, "Failed to submit vote");
  }
}
