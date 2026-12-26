import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, cleanName, joinSession } from "@/lib/pick-sessions";
import { PLAYER_BODY, readSecrets, setSecretCookie } from "../../http";
import { apiRoute, readJson } from "@/lib/api-route";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/join
 * Join as a new player, or rejoin with the secret cookie of that name
 */
export const POST = apiRoute(
  "Failed to join session",
  async (request: NextRequest, { params }: Params) => {
    const { code } = await params;
    const body = await readJson(request, PLAYER_BODY);
    const playerName = cleanName(body.playerName);

    if (!playerName) {
      return NextResponse.json(
        { error: "Player name is required" },
        { status: 400 }
      );
    }

    const { session, player, secret, isRejoining } = await joinSession(
      code,
      playerName,
      readSecrets(request, code)
    );
    await broadcastSession(code);

    const response = NextResponse.json({
      player,
      session: {
        code: session.code,
        hostName: session.hostName,
        status: session.status,
      },
      isRejoining,
    });
    setSecretCookie(request, response, session.code, secret);
    return response;
  }
);
