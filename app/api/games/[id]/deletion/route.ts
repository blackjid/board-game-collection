import { NextRequest, NextResponse } from "next/server";
import { apiRoute } from "@/lib/api-route";
import { requireCollectionManager } from "@/lib/auth";
import { getGameDeletion } from "@/lib/delete-game";

/** GET /api/games/[id]/deletion: what deleting the game would erase */
export const GET = apiRoute(
  "Failed to check the game",
  async (_request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const user = await requireCollectionManager();
    return NextResponse.json({ deletion: await getGameDeletion((await params).id, user) });
  },
  "Game not found"
);
