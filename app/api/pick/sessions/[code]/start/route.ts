import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, startSession } from "@/lib/pick-sessions";
import { readPlayerId, readSecrets } from "../../http";
import { apiRoute } from "@/lib/api-route";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/start
 * Start picking (host only)
 */
export const POST = apiRoute(
  "Failed to start session",
  async (request: NextRequest, { params }: Params) => {
    const { code } = await params;
    await startSession(code, readSecrets(request, code), await readPlayerId(request));
    return NextResponse.json({ success: true, session: await broadcastSession(code) });
  }
);
