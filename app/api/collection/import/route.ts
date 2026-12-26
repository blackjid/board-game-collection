import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { denyUnlessAdmin } from "@/lib/api-auth";
import {
  performSyncWithAutoScrape,
  getBggUsername,
  getHeldRemovals,
  keepHeldRemovals,
} from "@/lib/sync";
import { OWNED } from "@/lib/ownership";
import { bggErrorStatus } from "@/lib/bgg/errors";

export async function POST(request: NextRequest) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  // Check for skipAutoScrape and collectionId in request body
  let skipAutoScrape = false;
  let collectionId: string | undefined;
  // Games an admin agreed to mark previously owned after a sync held them back
  let confirmRemovals: string[] | undefined;
  // Held games an admin still owns: no sync needed, or wanted
  let keepRemovals: string[] | undefined;
  const strings = (list: unknown[]) => list.filter((id): id is string => typeof id === "string");
  try {
    const body = await request.json();
    skipAutoScrape = body.skipAutoScrape === true;
    collectionId = typeof body.collectionId === "string" ? body.collectionId : undefined;
    if (Array.isArray(body.confirmRemovals)) {
      confirmRemovals = strings(body.confirmRemovals);
    }
    if (Array.isArray(body.keepRemovals)) keepRemovals = strings(body.keepRemovals);
  } catch {
    // No body or invalid JSON - use defaults
  }

  if (keepRemovals) {
    const kept = await keepHeldRemovals(keepRemovals);
    return NextResponse.json({
      success: true,
      message: `Kept ${kept} game${kept !== 1 ? "s" : ""}. Syncs no longer change them`,
    });
  }

  const result = await performSyncWithAutoScrape(
    collectionId,
    skipAutoScrape,
    ...(confirmRemovals ? [confirmRemovals] : [])
  );

  if (!result.success) {
    return NextResponse.json(
      { success: false, error: result.error, code: result.errorCode },
      { status: result.errorCode ? bggErrorStatus(result.errorCode) : 500 }
    );
  }

  return NextResponse.json({
    success: true,
    message:
      `Sync complete: ${result.added} added, ${result.removed} removed` +
      (result.held
        ? `. Held back: ${result.held} no longer listed on BGG, confirm in Settings`
        : "") +
      (result.incomplete
        ? ". BGG's list was incomplete, so nothing was marked previously owned"
        : ""),
    incomplete: result.incomplete,
    added: result.added,
    removed: result.removed,
    held: result.held,
    total: result.total,
    created: result.created,
    updated: result.updated,
    autoScraped: result.autoScraped,
    autoScrapeFailed: result.autoScrapeFailed,
  });
}

export async function GET() {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  // Return the last sync status
  const lastSync = await prisma.syncLog.findFirst({
    orderBy: { syncedAt: "desc" },
  });

  const totalGames = await prisma.game.count();

  // Count games in collections (active games)
  const activeGameIds = await prisma.collectionGame.findMany({
    where: OWNED,
    select: { gameId: true },
    distinct: ["gameId"],
  });
  const activeGames = activeGameIds.length;

  const scrapedGames = await prisma.game.count({ where: { lastScraped: { not: null } } });

  // Unscraped active games
  const unscrapedActiveGameIds = await prisma.collectionGame.findMany({
    where: {
      ...OWNED,
      game: { lastScraped: null },
    },
    select: { gameId: true },
    distinct: ["gameId"],
  });
  const unscrapedActiveGames = unscrapedActiveGameIds.length;

  const bggUsername = await getBggUsername();

  return NextResponse.json({
    lastSync,
    bggUsername,
    heldRemovals: await getHeldRemovals(),
    stats: {
      total: totalGames,
      active: activeGames,
      scraped: scrapedGames,
      unscrapedActive: unscrapedActiveGames,
    },
  });
}
