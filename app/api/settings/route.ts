import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getBggClient } from "@/lib/bgg";
import { chunk } from "@/lib/chunk";
import { BggError, bggErrorStatus } from "@/lib/bgg/errors";
import type { BggCollectionItem } from "@/lib/bgg/types";
import {
  IMPORT_TX_OPTIONS,
  importCollectionGames,
  queueNewGames,
  sameBggUsername,
} from "@/lib/sync";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, checkLength, isOptionalText, readJson } from "@/lib/api-route";

const SETTINGS_ID = "default";

export async function GET() {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  // Get settings from the primary collection for backward compatibility
  const primaryCollection = await prisma.collection.findFirst({
    where: { isPrimary: true },
  });

  // Return a settings-like object from the primary collection
  return NextResponse.json({
    id: SETTINGS_ID,
    collectionName: primaryCollection?.name || null,
    bggUsername: primaryCollection?.bggUsername || null,
    syncSchedule: primaryCollection?.syncSchedule || "manual",
    autoScrapeNewGames: primaryCollection?.autoScrapeNewGames || false,
    lastScheduledSync: primaryCollection?.lastSyncedAt || null,
    updatedAt: primaryCollection?.updatedAt || new Date(),
  });
}

export const PATCH = apiRoute("Failed to save settings", updateSettings);

async function updateSettings(request: NextRequest) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const body = await readJson<{
    collectionName?: string | null;
    bggUsername?: string | null;
    syncSchedule?: string;
    autoScrapeNewGames?: boolean;
  }>(request);
  const { syncSchedule, autoScrapeNewGames } = body;
  checkLength(body.collectionName, "Collection name", 100);
  check(isOptionalText(body.collectionName, 100), "Invalid collection name");
  check(isOptionalText(body.bggUsername, 100), "Invalid BGG username");
  check(
    syncSchedule === undefined || ["manual", "daily", "weekly"].includes(syncSchedule),
    "Invalid sync schedule"
  );
  check(
    autoScrapeNewGames === undefined || typeof autoScrapeNewGames === "boolean",
    "Invalid autoScrapeNewGames"
  );
  // undefined = not sent, null = cleared
  const bggUsername: string | null | undefined =
    body.bggUsername === undefined ? undefined : String(body.bggUsername ?? "").trim() || null;

  // undefined = not sent, "" = back to the default name
  const collectionName = body.collectionName === null ? "" : body.collectionName?.trim();

  // Get or create the primary collection
  let primaryCollection = await prisma.collection.findFirst({
    where: { isPrimary: true },
  });

  if (!primaryCollection) {
    primaryCollection = await prisma.collection.create({
      data: {
        name: collectionName || bggUsername || "My Collection",
        type: bggUsername ? "bgg_sync" : "manual",
        isPrimary: true,
        bggUsername: bggUsername || null,
        syncSchedule: syncSchedule || "manual",
        autoScrapeNewGames: autoScrapeNewGames || false,
      },
    });
  } else {
    const { id, bggUsername: oldUsername } = primaryCollection;
    const usernameChanged =
      bggUsername !== undefined && !sameBggUsername(oldUsername, bggUsername);

    const data = {
      ...(collectionName !== undefined && {
        name: collectionName || (bggUsername === undefined ? oldUsername : bggUsername) || "My Collection",
      }),
      ...(bggUsername !== undefined && {
        bggUsername,
        type: bggUsername ? "bgg_sync" : "manual",
      }),
      ...(syncSchedule !== undefined && { syncSchedule }),
      ...(autoScrapeNewGames !== undefined && { autoScrapeNewGames }),
      // The sync history belongs to the old username
      ...(usernameChanged && {
        lastSyncedAt: null,
        lastAttemptAt: null,
        nextAttemptAt: null,
        syncFailureCount: 0,
      }),
    };

    // Switching from one account to another replaces the synced games. Setting
    // a first username or clearing it never removes anything.
    if (usernameChanged && oldUsername?.trim() && bggUsername) {
      // Fetch before touching anything, and outside the transaction
      let games: BggCollectionItem[];
      try {
        games = await getBggClient().getCollection(bggUsername);
      } catch (error) {
        console.error(`[Settings] Could not fetch collection of "${bggUsername}":`, error);
        const bggError = error instanceof BggError ? error : null;
        return NextResponse.json(
          {
            error: `Username not changed. ${bggError?.message ?? "Could not fetch the new collection."}`,
            code: bggError?.code,
          },
          { status: bggError ? bggErrorStatus(bggError.code) : 500 }
        );
      }

      // Only synced games can be removed: manual and contributed ones stay
      const removable = { collectionId: id, addedBy: "sync", contributorId: null };

      // An empty list is valid, but swapping to it would remove every synced game
      if (games.length === 0 && (await prisma.collectionGame.count({ where: removable })) > 0) {
        return NextResponse.json(
          {
            error: `Username not changed. BoardGameGeek lists no owned games for "${bggUsername}", which would remove every synced game. To switch anyway without removing games, clear the username first.`,
          },
          { status: 409 }
        );
      }

      console.log(`[Settings] BGG username changing from "${oldUsername}" to "${bggUsername}"`);

      let swapped;
      try {
        swapped = await prisma.$transaction(async (tx) => {
          // Diff in memory: a notIn over a large collection exceeds SQLite's
          // parameter limit
          const keep = new Set(games.map((g) => g.id));
          const links = await tx.collectionGame.findMany({
            where: removable,
            select: { id: true, gameId: true },
          });
          const stale = links.filter((l) => !keep.has(l.gameId)).map((l) => l.id);
          for (const ids of chunk(stale)) {
            await tx.collectionGame.deleteMany({ where: { id: { in: ids } } });
          }
          const imported = await importCollectionGames(tx, id, games);
          const collection = await tx.collection.update({
            where: { id },
            data: { ...data, lastSyncedAt: new Date(), lastAttemptAt: new Date() },
          });
          await tx.syncLog.create({
            data: { username: bggUsername, gamesFound: games.length, status: "success" },
          });
          return { collection, newGameIds: imported.newGameIds };
        }, IMPORT_TX_OPTIONS);
      } catch (error) {
        console.error("[Settings] Failed to swap collections, nothing changed:", error);
        return NextResponse.json(
          { error: "Username not changed. Could not import the new collection." },
          { status: 500 }
        );
      }

      primaryCollection = swapped.collection;
      if (primaryCollection.autoScrapeNewGames) {
        await queueNewGames(swapped.newGameIds);
      }
    } else {
      primaryCollection = await prisma.collection.update({ where: { id }, data });
    }
  }

  // Return a settings-like object
  return NextResponse.json({
    id: SETTINGS_ID,
    collectionName: primaryCollection.name,
    bggUsername: primaryCollection.bggUsername,
    syncSchedule: primaryCollection.syncSchedule,
    autoScrapeNewGames: primaryCollection.autoScrapeNewGames,
    lastScheduledSync: primaryCollection.lastSyncedAt,
    updatedAt: primaryCollection.updatedAt,
  });
}
