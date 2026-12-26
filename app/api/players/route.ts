import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { denyUnlessUser } from "@/lib/api-auth";
import { createPlayer, listPlayers, searchPlayers } from "@/lib/players";
import type { CreatePlayerInput } from "@/types/player";
import { apiRoute, check, isOptionalText, readJson } from "@/lib/api-route";

/**
 * GET /api/players
 * List or search players
 * Query params: search (optional)
 */
export const GET = apiRoute(
  "Failed to list players",
  async (request: NextRequest) => {
    const denied = await denyUnlessUser();
    if (denied) return denied;

    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get("search") || undefined;

    // Use lightweight search for autocomplete, full list for management
    if (search) {
      const players = await searchPlayers(search);
      return NextResponse.json({ players });
    } else {
      const players = await listPlayers();
      return NextResponse.json({ players });
    }
  }
);

/**
 * POST /api/players
 * Create a new player
 * Body: CreatePlayerInput
 */
export const POST = apiRoute(
  "Failed to create player",
  async (request: NextRequest) => {
    await requireAuth();
    const body = await readJson<CreatePlayerInput>(request);
    check(
      isOptionalText(body.displayName, 100) &&
        isOptionalText(body.firstName, 100) &&
        isOptionalText(body.lastName, 100),
      "Names must be text of at most 100 characters"
    );

    // Validation
    if (!body.displayName || body.displayName.trim() === "") {
      return NextResponse.json(
        { error: "displayName is required" },
        { status: 400 }
      );
    }

    const player = await createPlayer({
      displayName: body.displayName.trim(),
      firstName: body.firstName?.trim(),
      lastName: body.lastName?.trim(),
    });

    return NextResponse.json({ player }, { status: 201 });
  }
);
