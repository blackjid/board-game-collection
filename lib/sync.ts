import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getBggClient } from "@/lib/bgg";
import { decodeHtmlEntities } from "@/lib/bgg/xmlapi2-client";
import { chunk } from "@/lib/chunk";
import { isBggId } from "@/lib/game-id";
import { isSuspiciousRemoval, parseHeldRemovals } from "@/lib/held-removals";
import { OWNED } from "@/lib/ownership";
import { BggError, type BggErrorCode } from "@/lib/bgg/errors";
import type { BggCollectionItem, BggGameDetails } from "@/lib/bgg/types";

// ============================================================================
// Types
// ============================================================================

export interface SyncResult {
  success: boolean;
  total: number;
  created: number;
  updated: number;
  newGameIds: string[];
  /** Games that joined the collection, or came back to it */
  added: number;
  /** Games newly marked previously owned */
  removed: number;
  /** Games BGG no longer lists that wait for an admin to confirm */
  held: number;
  /** BGG's list was short, so nothing was marked previously owned */
  incomplete?: boolean;
  error?: string;
  errorCode?: BggErrorCode;
}

export interface SyncWithAutoScrapeResult extends SyncResult {
  autoScraped: number;
  autoScrapeFailed: number;
}

// ============================================================================
// Collection Helpers
// ============================================================================

/**
 * Get the primary collection (or create one if it doesn't exist)
 */
export async function getPrimaryCollection() {
  let collection = await prisma.collection.findFirst({
    where: { isPrimary: true },
  });

  if (!collection) {
    collection = await prisma.collection.create({
      data: {
        name: "My Collection",
        type: "manual",
        isPrimary: true,
      },
    });
  }

  return collection;
}

/**
 * Get the BGG username from the primary collection
 */
export async function getBggUsername(): Promise<string> {
  const collection = await getPrimaryCollection();
  return collection.bggUsername || "";
}

/**
 * Get settings from the primary collection
 * This is a compatibility layer for code that expects the old Settings model
 */
export async function getSettings() {
  const collection = await getPrimaryCollection();

  return {
    id: collection.id,
    bggUsername: collection.bggUsername,
    collectionName: collection.name,
    syncSchedule: collection.syncSchedule,
    autoScrapeNewGames: collection.autoScrapeNewGames,
    lastScheduledSync: collection.lastSyncedAt,
  };
}

// ============================================================================
// Importing
// ============================================================================

// Large collections need longer than Prisma's 5 second default
export const IMPORT_TX_OPTIONS = { maxWait: 10_000, timeout: 120_000 };

/** BGG usernames ignore case, and people paste stray spaces */
export function sameBggUsername(a?: string | null, b?: string | null): boolean {
  return (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
}

/**
 * Upsert the fetched games and their links to the collection. Only basic info is
 * updated, so scraped data survives. A synced game BGG lists again is owned
 * again; nothing is removed here (see markRemovals).
 */
export async function importCollectionGames(
  tx: Prisma.TransactionClient,
  collectionId: string,
  games: BggCollectionItem[]
) {
  let created = 0;
  let updated = 0;
  let added = 0;
  const newGameIds: string[] = [];

  for (const game of games) {
    const existing = await tx.game.findUnique({ where: { id: game.id } });

    if (existing) {
      // Update only if name or year changed
      if (existing.name !== game.name || existing.yearPublished !== game.yearPublished) {
        await tx.game.update({
          where: { id: game.id },
          data: {
            name: game.name,
            yearPublished: game.yearPublished,
            // isExpansion belongs to the scrape: the collection API
            // reports expansions as "boardgame"
          },
        });
        updated++;
      }
    } else {
      await tx.game.create({
        data: {
          id: game.id,
          name: game.name,
          yearPublished: game.yearPublished,
          isExpansion: game.isExpansion,
        },
      });
      created++;
      newGameIds.push(game.id);
    }

    // Ensure game is in this collection
    const link = await tx.collectionGame.findUnique({
      where: { collectionId_gameId: { collectionId, gameId: game.id } },
    });

    if (!link) {
      await tx.collectionGame.create({
        data: { collectionId, gameId: game.id, addedBy: "sync" },
      });
      added++;
    } else if (link.removedAt && link.addedBy === "sync") {
      await tx.collectionGame.update({ where: { id: link.id }, data: { removedAt: null } });
      added++;
    }
    // A link added by hand stays "manual": promoting it would let a later sync
    // mark it. Legacy synced links were relabelled by a migration
  }

  return { created, updated, added, newGameIds };
}

/**
 * Mark synced games that BGG's complete, successful answer no longer lists as
 * previously owned. Too many at once are held back for an admin to confirm.
 * Links added by hand are never touched, and nothing is deleted.
 */
async function markRemovals(
  tx: Prisma.TransactionClient,
  collectionId: string,
  games: BggCollectionItem[],
  confirmed: string[],
  tracked: boolean
) {
  // Contributed games are someone else's: BGG not listing them says nothing
  const links = await tx.collectionGame.findMany({
    where: { collectionId, addedBy: "sync", contributorId: null, ...OWNED },
    select: { id: true, gameId: true },
  });
  // Diff in memory: a notIn over a large collection exceeds SQLite's limit
  const listed = new Set(games.map((g) => g.id));
  const missing = links.filter((l) => !listed.has(l.gameId));

  const approved = new Set(confirmed);
  const unconfirmed = missing.filter((l) => !approved.has(l.gameId));
  // Until removals have been tracked once, everything sold since the collection
  // was first imported shows up together: an admin looks at any of it
  // A confirmation covers only the games shown before this fresh BGG request.
  const held =
    !tracked || approved.size > 0 || isSuspiciousRemoval(listed.size, links.length, unconfirmed.length)
      ? unconfirmed
      : [];
  const heldIds = new Set(held.map((l) => l.id));
  const remove = missing.filter((l) => !heldIds.has(l.id)).map((l) => l.id);

  const removedAt = new Date();
  for (const ids of chunk(remove)) {
    await tx.collectionGame.updateMany({ where: { id: { in: ids } }, data: { removedAt } });
  }
  await tx.collection.update({
    where: { id: collectionId },
    data: {
      heldRemovals: held.length ? JSON.stringify(held.map((l) => l.gameId)) : null,
      tracksRemovals: tracked || held.length === 0,
    },
  });

  return { removed: remove.length, held: held.length };
}

/**
 * "I still own these": held games become hand-added links, which no sync marks.
 * @returns how many were kept
 */
export async function keepHeldRemovals(gameIds: string[]): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const primary = await tx.collection.findFirst({
      where: { isPrimary: true },
      select: { id: true, heldRemovals: true },
    });
    if (!primary) return 0;
    const wanted = new Set(gameIds);
    const held = parseHeldRemovals(primary.heldRemovals);
    const kept = held.filter((id) => wanted.has(id));
    for (const part of chunk(kept)) {
      await tx.collectionGame.updateMany({
        where: { collectionId: primary.id, gameId: { in: part }, addedBy: "sync", ...OWNED },
        data: { addedBy: "manual" },
      });
    }
    const rest = held.filter((id) => !wanted.has(id));
    await tx.collection.update({
      where: { id: primary.id },
      data: {
        heldRemovals: rest.length ? JSON.stringify(rest) : null,
        ...(rest.length === 0 && { tracksRemovals: true }),
      },
    });
    return kept.length;
  }, IMPORT_TX_OPTIONS);
}

/** The primary collection's games waiting for an admin to confirm their removal */
export async function getHeldRemovals(): Promise<{ id: string; name: string }[]> {
  const primary = await prisma.collection.findFirst({
    where: { isPrimary: true },
    select: { id: true, heldRemovals: true },
  });
  const ids = parseHeldRemovals(primary?.heldRemovals);
  if (!primary || ids.length === 0) return [];
  const links = (
    await Promise.all(
      chunk(ids).map((part) =>
        prisma.collectionGame.findMany({
          where: { collectionId: primary.id, gameId: { in: part }, ...OWNED },
          select: { game: { select: { id: true, name: true } } },
        })
      )
    )
  ).flat();
  return links.map((l) => l.game).sort((a, b) => a.name.localeCompare(b.name));
}

// ============================================================================
// Sync Collection (Main Import Function)
// ============================================================================

const USERNAME_CHANGED = "BGG username changed during the sync; nothing was imported";

// Backoff after failed syncs: 5 min, doubling, at most 6 hours. BGG's
// Retry-After wins when longer, up to a day.
const BACKOFF_BASE_MS = 5 * 60 * 1000;
const BACKOFF_MAX_MS = 6 * 60 * 60 * 1000;
const RETRY_AFTER_CEILING_MS = 24 * 60 * 60 * 1000;

function nextAttempt(failures: number, retryAfterMs = 0): Date {
  const backoff = Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
  return new Date(Date.now() + Math.max(backoff, Math.min(retryAfterMs, RETRY_AFTER_CEILING_MS)));
}

// Shared by every bundle, so the rolling refresh can stay out of a sync's way
const globalForSync = globalThis as unknown as {
  syncsRunning?: number;
  syncQueue?: Map<string, Promise<unknown>>;
  /** Syncs still waiting their turn, by what they would do */
  syncWaiting?: Map<string, Promise<SyncResult>>;
};

export function isSyncRunning(): boolean {
  return !!globalForSync.syncsRunning;
}

/**
 * One sync of a collection at a time: a slow, older answer from BGG must not be
 * applied over a newer one.
 * @param confirmRemovals game ids an admin agreed to mark previously owned
 */
export async function syncCollection(
  collectionId?: string,
  confirmRemovals: string[] = []
): Promise<SyncResult> {
  const queue = (globalForSync.syncQueue ??= new Map());
  const waiting = (globalForSync.syncWaiting ??= new Map());
  const key = collectionId ?? "primary";
  globalForSync.syncsRunning = (globalForSync.syncsRunning ?? 0) + 1;
  // An identical sync that has not started yet will do for this caller too
  const same = `${key}:${[...confirmRemovals].sort().join()}`;
  let run = waiting.get(same);
  if (!run) {
    run = (queue.get(key) ?? Promise.resolve())
      .catch(() => {})
      .then(() => {
        waiting.delete(same);
        return runSync(collectionId, confirmRemovals);
      });
    waiting.set(same, run);
    queue.set(key, run);
  }
  try {
    return await run;
  } finally {
    globalForSync.syncsRunning--;
  }
}

/**
 * Sync a specific collection from BGG
 * @param collectionId - The collection ID to sync. If not provided, syncs the primary collection.
 */
async function runSync(
  collectionId: string | undefined,
  confirmRemovals: string[]
): Promise<SyncResult> {
  // Get the collection to sync
  const collection = collectionId
    ? await prisma.collection.findUnique({ where: { id: collectionId } })
    : await getPrimaryCollection();

  if (!collection) {
    return {
      success: false,
      total: 0,
      created: 0,
      updated: 0,
      newGameIds: [],
      added: 0,
      removed: 0,
      held: 0,
      error: "Collection not found",
    };
  }

  if (!collection.bggUsername) {
    return {
      success: false,
      total: 0,
      created: 0,
      updated: 0,
      newGameIds: [],
      added: 0,
      removed: 0,
      held: 0,
      error: "No BGG username configured for this collection",
    };
  }

  const bggUsername = collection.bggUsername;
  await prisma.collection.update({
    where: { id: collection.id },
    data: { lastAttemptAt: new Date() },
  });
  console.log(`[Sync] Starting collection import for user: ${bggUsername}...`);

  try {
    // Use the BGG client to fetch collection
    const client = getBggClient();
    const { games, complete } = await client.getCollection(bggUsername);
    console.log(`[Sync] Found ${games.length} games in collection`);

    const result = await prisma.$transaction(async (tx) => {
      // The username may have been changed while BGG was answering
      const current = await tx.collection.findUnique({
        where: { id: collection.id },
        select: { bggUsername: true, type: true, tracksRemovals: true },
      });
      if (!sameBggUsername(current?.bggUsername, bggUsername)) {
        throw new Error(USERNAME_CHANGED);
      }
      const imported = await importCollectionGames(tx, collection.id, games);
      const removals =
        current?.type === "bgg_sync" && complete
          ? await markRemovals(
              tx,
              collection.id,
              games,
              confirmRemovals,
              current.tracksRemovals
            )
          : { removed: 0, held: 0 };
      return { ...imported, ...removals };
    }, IMPORT_TX_OPTIONS);
    const { created, updated, added, removed, held, newGameIds } = result;

    // Update collection's lastSyncedAt
    await prisma.collection.update({
      where: { id: collection.id },
      data: { lastSyncedAt: new Date(), syncFailureCount: 0, nextAttemptAt: null },
    });

    // Log the sync
    await prisma.syncLog.create({
      data: {
        username: bggUsername,
        gamesFound: games.length,
        status: "success",
      },
    });

    console.log(`[Sync] Import complete: ${added} added, ${removed} removed, ${updated} updated`);
    if (!complete) {
      console.warn("[Sync] BGG's list was incomplete; nothing marked previously owned");
    }
    if (held > 0) {
      console.warn(
        `[Sync] BGG no longer lists ${held} game(s); not marked previously owned until an admin confirms in Settings`
      );
    }

    return {
      success: true,
      total: games.length,
      created,
      updated,
      newGameIds,
      added,
      removed,
      held,
      ...(!complete && { incomplete: true }),
    };
  } catch (error) {
    // If the username changed meanwhile, this attempt says nothing about the
    // new account: abort without logging a failure or backing off
    const current = await prisma.collection.findUnique({
      where: { id: collection.id },
      select: { bggUsername: true },
    });
    if (current && !sameBggUsername(current.bggUsername, bggUsername)) {
      console.log(`[Sync] ${USERNAME_CHANGED}`);
      return {
        success: false,
        total: 0,
        created: 0,
        updated: 0,
        newGameIds: [],
        added: 0,
        removed: 0,
        held: 0,
        error: USERNAME_CHANGED,
      };
    }

    console.error("[Sync] Import failed:", error);

    const message = error instanceof BggError ? error.message : String(error);

    // Log the failed sync; lastSyncedAt stays where it was
    await prisma.collection.update({
      where: { id: collection.id },
      data: {
        syncFailureCount: { increment: 1 },
        nextAttemptAt: nextAttempt(
          collection.syncFailureCount + 1,
          error instanceof BggError ? error.retryAfterMs : undefined
        ),
      },
    });
    await prisma.syncLog.create({
      data: {
        username: bggUsername,
        gamesFound: 0,
        status: "failed",
        error: message,
      },
    });

    return {
      success: false,
      total: 0,
      created: 0,
      updated: 0,
      newGameIds: [],
      added: 0,
      removed: 0,
      held: 0,
      error: message,
      errorCode: error instanceof BggError ? error.code : undefined,
    };
  }
}

// ============================================================================
// Sync with Auto-Scrape (Used by both manual and scheduled sync)
// ============================================================================

/** Queue newly imported games for scraping (non-blocking) */
export async function queueNewGames(gameIds: string[]): Promise<number> {
  if (gameIds.length === 0) return 0;

  // Import queue here to avoid circular dependency
  const { enqueueScrapeMany } = await import("./scrape-queue");

  console.log(`[Sync] Queueing ${gameIds.length} new games for auto-scrape...`);
  const games = await prisma.game.findMany({
    where: { id: { in: gameIds } },
    select: { id: true, name: true },
  });
  // Awaited so a shutdown or a failed write can't drop them unnoticed
  try {
    await enqueueScrapeMany(games.map((g) => ({ id: g.id, name: g.name })));
  } catch (error) {
    console.error("[Sync] Could not queue new games for scraping:", error);
    return 0;
  }
  return games.length;
}

export async function performSyncWithAutoScrape(
  collectionId?: string,
  skipAutoScrape: boolean = false,
  confirmRemovals?: string[]
): Promise<SyncWithAutoScrapeResult> {
  // Get the collection to sync
  const collection = collectionId
    ? await prisma.collection.findUnique({ where: { id: collectionId } })
    : await getPrimaryCollection();

  if (!collection) {
    return {
      success: false,
      total: 0,
      created: 0,
      updated: 0,
      newGameIds: [],
      added: 0,
      removed: 0,
      held: 0,
      autoScraped: 0,
      autoScrapeFailed: 0,
      error: "Collection not found",
    };
  }

  // Run the sync
  const result = await syncCollection(collection.id, confirmRemovals);

  // Count of games queued for auto-scrape
  let autoScraped = 0;
  const autoScrapeFailed = 0;

  // Auto-scrape new games if enabled and not skipped
  if (result.success && collection.autoScrapeNewGames && !skipAutoScrape) {
    autoScraped = await queueNewGames(result.newGameIds);
  }

  return {
    ...result,
    autoScraped, // Note: This now means "queued for scraping"
    autoScrapeFailed,
  };
}

// ============================================================================
// Game Scraping (Fetch Details from BGG)
// ============================================================================

/**
 * Strip HTML tags from text
 */
export function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Fetch and store games, one BGG request per 20. Returns why each failed game
 * failed; throws when the request itself did, or brought none of them, so
 * nothing was learned.
 */
export async function scrapeGames(gameIds: string[]): Promise<Map<string, string>> {
  const failed = new Map<string, string>();
  const wanted: string[] = [];

  for (const id of gameIds) {
    const game = await prisma.game.findUnique({ where: { id } });
    if (!game) failed.set(id, "Game is not in the database");
    // One malformed id could get the whole request rejected
    else if (!isBggId(id)) failed.set(id, "Not a BoardGameGeek id");
    else wanted.push(id);
  }
  if (wanted.length === 0) return failed;

  console.log(`[Scrape] Fetching ${wanted.length} game(s) from BGG`);
  const details = await getBggClient().getGamesDetails(wanted, { versions: true });
  const byId = new Map(details.map((d) => [d.id, d]));
  if (!wanted.some((id) => byId.has(id))) {
    const which = wanted.length === 1 ? "this game" : "any of these games";
    const message = `BoardGameGeek returned no data for ${which}`;
    throw new BggError("BGG_UPSTREAM", message, undefined, true);
  }

  for (const id of wanted) {
    const game = byId.get(id);
    if (!game) {
      failed.set(id, "BoardGameGeek returned no data for this game");
      continue;
    }
    try {
      await saveGame(game);
    } catch (error) {
      console.error(`[Scrape] Failed for ${id}:`, error);
      failed.set(id, error instanceof Error ? error.message : String(error));
    }
  }

  return failed;
}

/**
 * The name belongs to the user's list (the collection sync, or whoever added the
 * game): BGG's primary name only fills an empty one. Otherwise the stored name
 * just has its HTML entities decoded.
 */
async function saveName(id: string, bggName: string) {
  const current = await prisma.game.findUnique({ where: { id }, select: { name: true } });
  if (!current) return;
  const name = current.name ? decodeHtmlEntities(current.name) : bggName;
  if (name === current.name) return;
  // Unless a sync renamed it just now
  await prisma.game.updateMany({ where: { id, name: current.name }, data: { name } });
}

/**
 * Store what BGG sent. Empty values are left out, so they never replace data we
 * have, and the user's own choices (selectedThumbnail, componentImages) are not
 * touched.
 */
async function saveGame(game: BggGameDetails) {
  const list = (values: unknown[]) => (values.length > 0 ? JSON.stringify(values) : undefined);

  await prisma.game.update({
    where: { id: game.id },
    data: {
      image: game.image || undefined,
      thumbnail: game.thumbnail || game.image || undefined,
      rating: game.rating ?? undefined,
      description: game.description || undefined,
      minPlayers: game.minPlayers ?? undefined,
      maxPlayers: game.maxPlayers ?? undefined,
      minPlaytime: game.minPlaytime ?? undefined,
      maxPlaytime: game.maxPlaytime ?? undefined,
      minAge: game.minAge ?? undefined,
      categories: list(game.categories),
      mechanics: list(game.mechanics),
      isExpansion: game.isExpansion,
      availableImages: list(game.galleryImages),
      lastScraped: new Date(),
      // Extended BGG statistics
      numRatings: game.numRatings ?? undefined,
      bggRank: game.bggRank ?? undefined,
      weight: game.weight ?? undefined,
      designers: list(game.designers),
      playerCountPoll: game.playerCountPoll ? JSON.stringify(game.playerCountPoll) : undefined,
    },
  });

  await saveName(game.id, game.name);
  await linkExpansions(game);
}

/**
 * Store "expands" relationships (from = expansion, to = base game) between a
 * scraped game and the games we already have, in both directions.
 */
async function linkExpansions({ id, isExpansion, baseGameIds, expansionIds }: BggGameDetails) {
  const bases = isExpansion ? baseGameIds : [];
  const relatedIds = [...bases, ...expansionIds].filter((other) => other !== id);
  if (relatedIds.length === 0) return;

  await prisma.$transaction(async (tx) => {
    const known = new Set(
      (await tx.game.findMany({ where: { id: { in: relatedIds } }, select: { id: true } })).map(
        (g) => g.id
      )
    );

    const link = (fromGameId: string, toGameId: string) =>
      tx.gameRelationship.upsert({
        where: { fromGameId_toGameId_type: { fromGameId, toGameId, type: "expands" } },
        create: { fromGameId, toGameId, type: "expands" },
        update: {},
      });

    // BGG's list of base games is authoritative for an expansion: replace it
    if (bases.length > 0) {
      await tx.gameRelationship.deleteMany({ where: { fromGameId: id, type: "expands" } });
      for (const baseId of bases.filter((b) => known.has(b))) {
        await link(id, baseId);
      }
    }

    // Expansions scraped before their base game was added
    const expansions = expansionIds.filter((e) => e !== id && known.has(e));
    for (const expansionId of expansions) {
      await link(expansionId, id);
    }
    // A scraped game already has its real type from BGG
    for (const ids of chunk(expansions)) {
      await tx.game.updateMany({
        where: { id: { in: ids }, lastScraped: null },
        data: { isExpansion: true },
      });
    }
  });
}

// ============================================================================
// Scheduled Sync Logic
// ============================================================================

export async function isSyncDue(): Promise<boolean> {
  const collection = await getPrimaryCollection();

  if (collection.syncSchedule === "manual" || !collection.bggUsername) {
    return false;
  }

  // Only the scheduler backs off; a manual sync always runs
  if (
    collection.syncFailureCount > 0 &&
    collection.nextAttemptAt &&
    Date.now() < collection.nextAttemptAt.getTime()
  ) {
    return false;
  }

  if (!collection.lastSyncedAt) {
    // Never synced before, sync now
    return true;
  }

  const now = new Date();
  const lastSync = new Date(collection.lastSyncedAt);
  const diffMs = now.getTime() - lastSync.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);
  const diffDays = diffHours / 24;

  switch (collection.syncSchedule) {
    case "daily":
      return diffHours >= 24;
    case "weekly":
      return diffDays >= 7;
    case "monthly":
      return diffDays >= 30;
    default:
      return false;
  }
}

export async function runScheduledSync(): Promise<void> {
  console.log("[Scheduler] Running scheduled sync...");

  const collection = await getPrimaryCollection();
  const result = await performSyncWithAutoScrape(collection.id);

  if (!result.success) {
    console.error(`[Scheduler] Sync failed: ${result.error}`);
  } else {
    if (result.autoScraped > 0) {
      console.log(`[Scheduler] Auto-scraped ${result.autoScraped} new games`);
    }
  }
}
