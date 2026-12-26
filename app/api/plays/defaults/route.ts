import { NextRequest, NextResponse } from "next/server";
import { denyUnlessUser } from "@/lib/api-auth";
import { apiRoute, check, isOptionalText } from "@/lib/api-route";
import { getPlayDefaults } from "@/lib/play-defaults";

/**
 * GET /api/plays/defaults
 * What the Log Play dialog can prefill. Query params: sessionCode (optional)
 */
export const GET = apiRoute(
  "Failed to load play defaults",
  async (request: NextRequest) => {
    const denied = await denyUnlessUser();
    if (denied) return denied;

    const sessionCode = request.nextUrl.searchParams.get("sessionCode") ?? undefined;
    check(isOptionalText(sessionCode, 16), "Invalid sessionCode");

    return NextResponse.json(await getPlayDefaults(sessionCode));
  }
);
