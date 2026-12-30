import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, isText, readJson } from "@/lib/api-route";
import { previewBggPlays } from "@/lib/bgg-plays";
import { bggErrorResponse } from "@/lib/bgg-response";

/**
 * POST /api/plays/import/preview { username }
 * The plays of that BoardGameGeek account that are not here. Saves nothing but
 * the name, as the check for games does
 */
export const POST = apiRoute("Failed to check BoardGameGeek", async (request: NextRequest) => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const body = await readJson(request);
  check(isText(body.username, 100) && body.username.trim(), "BGG username is required");
  const username = body.username.trim();
  try {
    const preview = await previewBggPlays(username);
    await prisma.collection.updateMany({ where: { isPrimary: true }, data: { bggUsername: username } });
    return NextResponse.json(preview);
  } catch (error) {
    return bggErrorResponse(error, "fetch the plays");
  }
});
