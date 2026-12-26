import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, castVote, DECISIONS, type Decision } from "@/lib/pick-sessions";
import { PLAYER_BODY, readSecrets } from "../../http";
import { apiRoute, readJson } from "@/lib/api-route";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/vote
 * Submit a vote (swipe) for a game. The server tracks progress and ends the
 * session when everyone is done.
 */
export const POST = apiRoute(
  "Failed to submit vote",
  async (request: NextRequest, { params }: Params) => {
    const { code } = await params;
    const body = await readJson(request, PLAYER_BODY);
    const { playerId, gameId, decision } = body;

    if (typeof gameId !== "string" || !DECISIONS.includes(decision as Decision)) {
      return NextResponse.json(
        { error: "Missing or invalid fields: gameId, decision" },
        { status: 400 }
      );
    }

    await castVote(code, readSecrets(request, code), {
      playerId: typeof playerId === "string" ? playerId : undefined,
      gameId,
      decision: decision as Decision,
    });
    return NextResponse.json({ success: true, session: await broadcastSession(code) });
  }
);
