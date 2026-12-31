import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { apiRoute, check, isOptionalText } from "@/lib/api-route";
import { getPlayDefaults } from "@/lib/play-defaults";

/**
 * GET /api/plays/defaults
 * What the Log Play dialog can prefill. Query params: sessionCode (optional)
 */
export const GET = apiRoute(
  "Failed to load play defaults",
  async (request: NextRequest) => {
    const user = await requireAuth();

    const sessionCode = request.nextUrl.searchParams.get("sessionCode") ?? undefined;
    check(isOptionalText(sessionCode, 16), "Invalid sessionCode");

    return NextResponse.json(await getPlayDefaults(sessionCode, user.id));
  }
);
