import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, startSession } from "@/lib/pick-sessions";
import { pickErrorResponse, readPlayerId, readSecrets } from "../../http";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/start
 * Start picking (host only)
 */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { code } = await params;
    await startSession(code, readSecrets(request, code), await readPlayerId(request));
    return NextResponse.json({ success: true, session: await broadcastSession(code) });
  } catch (error) {
    return pickErrorResponse(error, "Failed to start session");
  }
}
