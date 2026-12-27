import { NextRequest, NextResponse } from "next/server";
import { broadcastResults, tieBreak, TIE_ACTIONS, type TieAction } from "@/lib/pick-sessions";
import { PLAYER_BODY, readSecrets } from "../../http";
import { apiRoute, check, readJson } from "@/lib/api-route";

interface Params {
  params: Promise<{ code: string }>;
}

/**
 * POST /api/pick/sessions/[code]/tiebreak
 * `action`: "start" or "end" (host), or "vote" with a `gameId` (once a player)
 */
export const POST = apiRoute(
  "Failed to update the tie-break",
  async (request: NextRequest, { params }: Params) => {
    const { code } = await params;
    const { playerId, action, gameId } = await readJson(request, PLAYER_BODY);
    check(TIE_ACTIONS.includes(action as TieAction), "Missing or invalid field: action");

    await tieBreak(code, readSecrets(request, code), {
      playerId: typeof playerId === "string" ? playerId : undefined,
      action: action as TieAction,
      gameId: typeof gameId === "string" ? gameId : undefined,
    });
    broadcastResults(code);
    return NextResponse.json({ success: true });
  }
);
