import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, cleanName, joinSession } from "@/lib/pick-sessions";
import { pickErrorResponse, readSecrets, setSecretCookie } from "../../http";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/join
 * Join as a new player, or rejoin with the secret cookie of that name
 */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { code } = await params;
    const body = await request.json().catch(() => null);
    const playerName = cleanName(body?.playerName);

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
  } catch (error) {
    return pickErrorResponse(error, "Failed to join session");
  }
}
