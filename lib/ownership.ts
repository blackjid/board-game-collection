import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

/**
 * A link with `removedAt` is a game that was previously owned. It stays in the
 * database for its history, but every listing leaves it out: spread this into
 * any CollectionGame query that asks what a collection holds now.
 */
export const OWNED = { removedAt: null } satisfies Prisma.CollectionGameWhereInput;

/**
 * For game lists not built from collection links (automatic lists, the rolling
 * refresh): all games but those only previously owned.
 */
export const NOT_PREVIOUSLY_OWNED = {
  OR: [{ collections: { none: {} } }, { collections: { some: OWNED } }],
} satisfies Prisma.GameWhereInput;

/** A game's record in the primary collection. Signed-in viewers only */
export interface Ownership {
  previouslyOwned: boolean;
  /** Kept up to date by the BGG sync, so not to be marked sold by hand */
  synced: boolean;
  /** Calendar day, YYYY-MM-DD */
  acquisitionDate: string | null;
  notes: string | null;
}

/** A date or notes: a record worth keeping when the game goes */
export const hasHistory = (link: { acquisitionDate?: Date | null; notes?: string | null }) =>
  !!(link.acquisitionDate || link.notes);

export async function findPrimaryLink(gameId: string) {
  return prisma.collectionGame.findFirst({
    where: { gameId, collection: { isPrimary: true } },
    include: { collection: { select: { type: true, bggUsername: true } } },
  });
}

/** Whether a BGG sync says if this is owned: not once no account is connected */
export const isSyncDecided = (link: {
  addedBy: string;
  collection: { type: string; bggUsername: string | null };
}) =>
  link.addedBy === "sync" &&
  link.collection.type === "bgg_sync" &&
  !!link.collection.bggUsername;

/** Null when the game was never in the primary collection */
export async function getOwnership(gameId: string): Promise<Ownership | null> {
  const link = await findPrimaryLink(gameId);
  return (
    link && {
      previouslyOwned: !!link.removedAt,
      synced: isSyncDecided(link),
      acquisitionDate: link.acquisitionDate?.toISOString().slice(0, 10) ?? null,
      notes: link.notes,
    }
  );
}
