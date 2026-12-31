import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, isOptionalText, isText, readJson } from "@/lib/api-route";
import { listGuests, trackGuests } from "@/lib/guests";
import { playerNameKey } from "@/lib/player-name";
import type { TrackGuestInput } from "@/types/player";

const MAX_GUESTS = 200;
const MAX_ROWS = 5000;

/**
 * GET /api/players/guests
 * The guests in all plays. Query params: name (optional, only that guest)
 */
export const GET = apiRoute("Failed to load guests", async (request: NextRequest) => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const name = request.nextUrl.searchParams.get("name") ?? undefined;
  check(isOptionalText(name, 100), "Invalid name");
  return NextResponse.json({ guests: await listGuests(name) });
});

/**
 * POST /api/players/guests
 * Make guests tracked players
 * Body: { guests: TrackGuestInput[] }
 */
export const POST = apiRoute("Failed to track guests", async (request: NextRequest) => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const { guests } = await readJson<{ guests: TrackGuestInput[] }>(request);
  check(
    Array.isArray(guests) && guests.length > 0 && guests.length <= MAX_GUESTS,
    `Choose 1 to ${MAX_GUESTS} guests`
  );
  for (const guest of guests) {
    check(guest && isText(guest.name, 100) && guest.name.trim(), "Every guest needs a name");
    check(
      guest.playerId === undefined || guest.playerId === null || (isText(guest.playerId, 64) && guest.playerId),
      "Invalid player"
    );
    check(
      guest.rowIds === undefined ||
        (Array.isArray(guest.rowIds) &&
          guest.rowIds.length > 0 &&
          guest.rowIds.length <= MAX_ROWS &&
          guest.rowIds.every((id) => isText(id, 64))),
      "Choose at least one play"
    );
  }
  check(new Set(guests.map((g) => playerNameKey(g.name))).size === guests.length, "A guest is listed twice");

  return NextResponse.json(await trackGuests(guests));
});
