import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, isText, readJson } from "@/lib/api-route";
import { compareWithBgg } from "@/lib/bgg-import";
import { BggError, bggErrorStatus } from "@/lib/bgg/errors";
import { getPrimaryCollection } from "@/lib/collections";
import { OWNED } from "@/lib/ownership";

/** GET /api/collection/import: the account checked last, and how many games lack details */
export const GET = apiRoute("Failed to load collection data", async () => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const [primary, total, withoutDetails] = await Promise.all([
    getPrimaryCollection({ select: { id: true, bggUsername: true } }),
    prisma.game.count({ where: { collections: { some: OWNED } } }),
    prisma.game.count({ where: { collections: { some: OWNED }, lastScraped: null } }),
  ]);
  return NextResponse.json({
    collectionId: primary?.id ?? null,
    bggUsername: primary?.bggUsername ?? null,
    total,
    withoutDetails,
  });
});

/**
 * POST /api/collection/import { username }
 * Compares that BoardGameGeek account with the collection, and remembers the
 * name. Adds nothing: the chosen games go through /api/collections/[id]/games/bulk
 */
export const POST = apiRoute("Failed to check BoardGameGeek", async (request: NextRequest) => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const body = await readJson(request);
  check(isText(body.username, 100) && body.username.trim(), "BGG username is required");
  const username = body.username.trim();

  try {
    const comparison = await compareWithBgg(username);
    // Only a name BoardGameGeek knows is worth remembering
    await prisma.collection.updateMany({ where: { isPrimary: true }, data: { bggUsername: username } });
    return NextResponse.json(comparison);
  } catch (error) {
    if (!(error instanceof BggError)) throw error;
    console.error(`[Import] Could not fetch the collection of "${username}":`, error);
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: bggErrorStatus(error.code) }
    );
  }
});
