import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin, denyUnlessUser } from "@/lib/api-auth";
import { getPlayerById, updatePlayer, deletePlayer } from "@/lib/players";
import type { UpdatePlayerInput } from "@/types/player";
import { apiRoute, check, isOptionalText, isText, readJson } from "@/lib/api-route";

/**
 * GET /api/players/[id]
 * Get a single player by ID
 */
export const GET = apiRoute(
  "Failed to fetch player",
  async (request: NextRequest,
  { params }: { params: Promise<{ id: string }> }) => {
    const denied = await denyUnlessUser();
    if (denied) return denied;

    const { id } = await params;
    const player = await getPlayerById(id);

    if (!player) {
      return NextResponse.json(
        { error: "Player not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ player });
  },
  "Player not found"
);

/**
 * PATCH /api/players/[id]
 * Update a player
 * Body: UpdatePlayerInput
 */
export const PATCH = apiRoute(
  "Failed to update player",
  async (request: NextRequest,
  { params }: { params: Promise<{ id: string }> }) => {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;
    const { id } = await params;
    const body = await readJson<UpdatePlayerInput>(request);
    check(
      (body.displayName === undefined || isText(body.displayName, 100)) &&
        isOptionalText(body.firstName, 100) &&
        isOptionalText(body.lastName, 100),
      "Names must be text of at most 100 characters"
    );
    check(isOptionalText(body.userId, 64), "Invalid user");

    // Validation
    if (body.displayName !== undefined && body.displayName.trim() === "") {
      return NextResponse.json(
        { error: "displayName cannot be empty" },
        { status: 400 }
      );
    }

    const player = await updatePlayer(id, {
      ...(body.displayName !== undefined && { displayName: body.displayName.trim() }),
      // null (or blank) clears the name
      ...(body.firstName !== undefined && { firstName: body.firstName?.trim() || null }),
      ...(body.lastName !== undefined && { lastName: body.lastName?.trim() || null }),
      ...(body.userId !== undefined && { userId: body.userId || null }),
    });

    return NextResponse.json({ player });
  },
  "Player not found"
);

/**
 * DELETE /api/players/[id]
 * Delete a player
 */
export const DELETE = apiRoute(
  "Failed to delete player",
  async (request: NextRequest,
  { params }: { params: Promise<{ id: string }> }) => {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;
    const { id } = await params;

    await deletePlayer(id);

    return NextResponse.json({ success: true });
  },
  "Player not found"
);
