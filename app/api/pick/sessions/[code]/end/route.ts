import { NextRequest, NextResponse } from "next/server";
import { broadcastSession, endSession } from "@/lib/pick-sessions";
import { pickErrorResponse, readPlayerId, readSecrets } from "../../http";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/end
 * End the session (host only). Repeating it keeps the stored results
 */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { code } = await params;
    await endSession(code, readSecrets(request, code), await readPlayerId(request));
    return NextResponse.json({ success: true, session: await broadcastSession(code) });
  } catch (error) {
    return pickErrorResponse(error, "Failed to end session");
  }
}
