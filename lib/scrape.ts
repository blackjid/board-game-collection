import prisma from "@/lib/prisma";
import { getBggClient } from "@/lib/bgg";
import { decodeHtmlEntities } from "@/lib/bgg/xmlapi2-client";
import { chunk } from "@/lib/chunk";
import { isBggId } from "@/lib/game-id";
import { BggError } from "@/lib/bgg/errors";
import type { BggGameDetails } from "@/lib/bgg/types";

// Games' details (ratings, images, player counts...) come from BoardGameGeek.
// What the collection holds does not: see lib/bgg-import.ts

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
 * The name belongs to whoever added the game: BGG's primary name only fills an empty one. Otherwise the stored name
 * just has its HTML entities decoded.
 */
async function saveName(id: string, bggName: string) {
  const current = await prisma.game.findUnique({ where: { id }, select: { name: true } });
  if (!current) return;
  const name = current.name ? decodeHtmlEntities(current.name) : bggName;
  if (name === current.name) return;
  // Unless it was renamed just now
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
