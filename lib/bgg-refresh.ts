/**
 * Slow rolling refresh: instrumentation.ts calls this hourly, and it rescrapes
 * the (up to) 20 games scraped longest ago, in one BGG request. Only games older
 * than BGG_REFRESH_DAYS (default 30; 0 turns it off), and only while no sync or
 * scrape queue is running. DISABLE_SCHEDULER turns it off too. lastScraped only
 * moves when a game was really scraped.
 */

import prisma from "./prisma";
import { OWNED } from "./ownership";
import { isBggConfigured } from "./bgg/client";
import { BggError } from "./bgg/errors";
import { isQueueBusy } from "./scrape-queue";
import { isSyncRunning, scrapeGames } from "./sync";

const BATCH_SIZE = 20;
const DEFAULT_AGE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// A request one game breaks would block the rotation: ask for fewer each time
// the answer is unusable, down to the culprit
let size = BATCH_SIZE;
// Games that failed, and when to try them again, so they don't block the rest
const setAside = new Map<string, number>();

function postpone(ids: Iterable<string>): void {
  for (const id of ids) setAside.set(id, Date.now() + DAY_MS);
}

function refreshAgeDays(): number {
  const value = process.env.BGG_REFRESH_DAYS?.trim();
  if (!value) return DEFAULT_AGE_DAYS;
  const days = Number(value);
  // A typo turns it off rather than refreshing everything
  return days > 0 ? days : 0;
}

/** Returns how many games were refreshed */
export async function refreshStaleGames(): Promise<number> {
  const days = refreshAgeDays();
  if (!days || !isBggConfigured() || isSyncRunning() || (await isQueueBusy())) return 0;

  for (const [id, until] of setAside) {
    if (until <= Date.now()) setAside.delete(id);
  }
  const games = await prisma.game.findMany({
    where: {
      lastScraped: { lt: new Date(Date.now() - days * DAY_MS) },
      collections: { some: OWNED },
      id: { notIn: [...setAside.keys()] },
    },
    orderBy: { lastScraped: "asc" },
    take: size,
    select: { id: true },
  });
  if (games.length === 0) return 0;
  const ids = games.map((g) => g.id);

  let failed: Map<string, string>;
  try {
    failed = await scrapeGames(ids);
  } catch (error) {
    // A network or server problem, a token or a rate limit is no game's fault
    if (error instanceof BggError && error.badAnswer) {
      if (ids.length === 1) postpone(ids);
      size = ids.length === 1 ? BATCH_SIZE : Math.floor(ids.length / 2);
    }
    throw error;
  }
  size = BATCH_SIZE;

  if (failed.size > 0) {
    console.warn("[Refresh] Not refreshed:", Object.fromEntries(failed));
    postpone(failed.keys());
  }

  console.log(`[Refresh] Refreshed ${ids.length - failed.size} game(s)`);
  return ids.length - failed.size;
}
