import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, endSession } from "@/lib/pick-sessions";
import { readPlayerId, readSecrets } from "../../http";
import { apiRoute } from "@/lib/api-route";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/end
 * End the session (host only). Repeating it keeps the stored results
 */
export const POST = apiRoute(
  "Failed to end session",
  async (request: NextRequest, { params }: Params) => {
    const { code } = await params;
    await endSession(code, readSecrets(request, code), await readPlayerId(request));
    return NextResponse.json({ success: true, session: await broadcastSession(code) });
  }
);
