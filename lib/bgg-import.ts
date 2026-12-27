import { getBggClient } from "@/lib/bgg";
import { getPrimaryCollection } from "@/lib/collections";
import prisma from "@/lib/prisma";
import type { BggCollectionItem } from "@/lib/bgg/types";

export interface BggComparison {
  /** On BoardGameGeek, never in the collection here */
  missing: BggCollectionItem[];
  /** Still on BoardGameGeek, marked previously owned here */
  previouslyOwned: BggCollectionItem[];
  /** Games in both */
  here: number;
  /** False when BoardGameGeek sent only part of the list */
  complete: boolean;
}

/**
 * What a BoardGameGeek account owns that the collection does not. Changes
 * nothing: an admin picks what to add, and adding is the same request as
 * anywhere else.
 */
export async function compareWithBgg(username: string): Promise<BggComparison> {
  const { games, complete } = await getBggClient().getCollection(username);
  const primary = await getPrimaryCollection({ select: { id: true } });
  const links = primary
    ? await prisma.collectionGame.findMany({
        where: { collectionId: primary.id },
        select: { gameId: true, removedAt: true },
      })
    : [];
  const owned = new Map(links.map((link) => [link.gameId, !link.removedAt]));

  const listed = [...new Map(games.map((game) => [game.id, game])).values()].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  return {
    missing: listed.filter((game) => !owned.has(game.id)),
    previouslyOwned: listed.filter((game) => owned.get(game.id) === false),
    here: listed.filter((game) => owned.get(game.id)).length,
    complete,
  };
}
