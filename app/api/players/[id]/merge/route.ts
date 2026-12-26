import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, isText, readJson } from "@/lib/api-route";
import { mergePlayers } from "@/lib/players";

/**
 * POST /api/players/[id]/merge
 * Merge this player into another and delete it
 * Body: { intoId: string }
 */
export const POST = apiRoute(
  "Failed to merge players",
  async (request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;

    const { id } = await params;
    const { intoId } = await readJson(request);
    check(
      isText(intoId, 64) && intoId && intoId !== id,
      "Choose a different player to merge into"
    );

    return NextResponse.json(await mergePlayers(id, intoId));
  }
);
