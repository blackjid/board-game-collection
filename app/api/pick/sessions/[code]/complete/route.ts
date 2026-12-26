import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, completePlayer } from "@/lib/pick-sessions";
import { readPlayerId, readSecrets } from "../../http";
import { apiRoute } from "@/lib/api-route";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/complete
 * Mark yourself as done picking; ends the session when everyone is
 */
export const POST = apiRoute(
  "Failed to mark player as complete",
  async (request: NextRequest, { params }: Params) => {
    const { code } = await params;
    await completePlayer(code, readSecrets(request, code), await readPlayerId(request));
    return NextResponse.json({ success: true, session: await broadcastSession(code) });
  }
);
