import { NextRequest, NextResponse } from "next/server";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute, readJson } from "@/lib/api-route";
import { smartListResolver } from "@/lib/smart-lists";
import { parseRule } from "@/lib/smart-list-rules";

/**
 * POST /api/collections/preview
 * { rule: { type, config } } -> how many games it matches now
 */
export const POST = apiRoute("Failed to count the games", async (request: NextRequest) => {
  const denied = await denyUnlessCollectionManager();
  if (denied) return denied;

  const { rule } = await readJson(request);
  const games = await smartListResolver()(parseRule(rule));
  return NextResponse.json({ count: games.length });
});
