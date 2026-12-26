import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, completePlayer } from "@/lib/pick-sessions";
import { pickErrorResponse, readPlayerId, readSecrets } from "../../http";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/complete
 * Mark yourself as done picking; ends the session when everyone is
 */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { code } = await params;
    await completePlayer(code, readSecrets(request, code), await readPlayerId(request));
    return NextResponse.json({ success: true, session: await broadcastSession(code) });
  } catch (error) {
    return pickErrorResponse(error, "Failed to mark player as complete");
  }
}
