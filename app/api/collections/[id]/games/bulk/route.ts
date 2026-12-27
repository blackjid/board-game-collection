import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { OWNED, removeLinks, REVIVED } from "@/lib/ownership";
import { enqueueScrapeMany } from "@/lib/scrape-queue";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, isObject, isOptionalText, isText, readJson } from "@/lib/api-route";
import { isBggId } from "@/lib/game-id";
import { assertChosenByHand } from "@/lib/smart-lists";
import { chunk } from "@/lib/chunk";
import { BULK_GAME_LIMIT_MESSAGE, MAX_BULK_GAMES, type BulkGame } from "@/lib/collection-requests";

function parseGames(value: unknown): BulkGame[] {
  check(Array.isArray(value) && value.length > 0, "games is required");
  check(value.length <= MAX_BULK_GAMES, BULK_GAME_LIMIT_MESSAGE);
  for (const game of value) {
    check(isObject(game) && isText(game.gameId, 64) && game.gameId, "Each game needs a gameId");
    check(isOptionalText(game.name, 300), "name must be at most 300 characters");
    check(game.yearPublished == null || Number.isInteger(game.yearPublished), "Invalid yearPublished");
    check(game.isExpansion === undefined || typeof game.isExpansion === "boolean", "Invalid isExpansion");
  }
  return [...new Map((value as BulkGame[]).map((game) => [game.gameId, game])).values()];
}

/**
 * POST /api/collections/[id]/games/bulk
 * { action: "add" | "remove" | "contributor", games, contributorId? }
 * All of it happens or none of it. Remove and contributor apply to games
 * currently owned. Add can also revive previously owned games.
 * `count` is how many changed.
 */
export const POST = apiRoute(
  "Failed to update games",
  async (request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const { id: collectionId } = await params;

    const denied = await denyUnlessAdmin();
    if (denied) return denied;

    const body = await readJson(request);
    const { action, contributorId } = body;
    check(action === "add" || action === "remove" || action === "contributor", "Invalid action");
    check(isOptionalText(contributorId, 64), "Invalid contributorId");
    const games = parseGames(body.games);
    const ids = games.map((game) => game.gameId);

    const result = await prisma.$transaction(async (tx) => {
      const collection = await tx.collection.findUnique({ where: { id: collectionId } });
      if (!collection) return null;
      assertChosenByHand(collection);

      const links = [];
      for (const part of chunk(ids)) {
        links.push(
          ...(await tx.collectionGame.findMany({
            where: { collectionId, gameId: { in: part }, ...(action !== "add" && OWNED) },
          }))
        );
      }
      let count = 0;
      let created: { id: string; name: string }[] = [];

      if (action === "remove") {
        count = await removeLinks(tx, collection.isPrimary, links);
      } else if (action === "contributor") {
        const nextContributor = contributorId ?? null;
        const changed = links.filter((link) => link.contributorId !== nextContributor);
        for (const part of chunk(changed)) {
          const updated = await tx.collectionGame.updateMany({
            where: { id: { in: part.map((link) => link.id) }, ...OWNED },
            data: { contributorId: nextContributor },
          });
          count += updated.count;
        }
      } else {
        const known = new Set<string>();
        for (const part of chunk(ids)) {
          const found = await tx.game.findMany({ where: { id: { in: part } }, select: { id: true } });
          found.forEach((game) => known.add(game.id));
        }
        const newGames = games
          .filter((game) => !known.has(game.gameId))
          .map(({ gameId, name, yearPublished, isExpansion }) => {
            check(name, "name is required for games not in the database");
            check(isBggId(gameId), "gameId must be a BoardGameGeek id (digits only)");
            return { id: gameId, name, yearPublished: yearPublished ?? null, isExpansion: isExpansion ?? false };
          });
        if (newGames.length) await tx.game.createMany({ data: newGames });
        created = newGames;

        // Previously owned games come back; the rest of the links stay as they are
        const revived = links.filter((link) => link.removedAt);
        for (const part of chunk(revived)) {
          await tx.collectionGame.updateMany({
            where: { id: { in: part.map((l) => l.id) } },
            data: { ...REVIVED, ...(contributorId !== undefined && { contributorId }) },
          });
        }
        const linked = new Set(links.map((link) => link.gameId));
        const added = ids.filter((id) => !linked.has(id));
        if (added.length) {
          await tx.collectionGame.createMany({
            data: added.map((gameId) => ({ collectionId, gameId, contributorId: contributorId ?? null })),
          });
        }
        count = added.length + revived.length;
      }

      if (count > 0) {
        await tx.collection.update({ where: { id: collectionId }, data: { updatedAt: new Date() } });
      }
      return { count, created };
    });

    if (!result) {
      return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    }
    // Queue new games for background scraping; they are added either way
    if (result.created.length) {
      try {
        await enqueueScrapeMany(result.created);
      } catch (error) {
        console.error("Failed to queue new games for scraping:", error);
      }
    }
    return NextResponse.json({ count: result.count });
  }
);
