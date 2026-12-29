import type { Prisma } from "@prisma/client";
import { chunk } from "@/lib/chunk";
import prisma from "@/lib/prisma";

/**
 * A link with `removedAt` is a game that was previously owned. It stays in the
 * database for its history, but every listing leaves it out: spread this into
 * any CollectionGame query that asks what a collection holds now.
 */
export const OWNED = { removedAt: null } satisfies Prisma.CollectionGameWhereInput;

/** OWNED, and more than wished for: what makes a game count as "in a collection" */
export const IN_A_COLLECTION = {
  ...OWNED,
  collection: { isWishlist: false },
} satisfies Prisma.CollectionGameWhereInput;

/**
 * For game queries not built from collection links (the rolling refresh): all
 * games but those only previously owned.
 */
export const NOT_PREVIOUSLY_OWNED = {
  OR: [{ collections: { none: {} } }, { collections: { some: OWNED } }],
} satisfies Prisma.GameWhereInput;

/** A game's record in the primary collection. Signed-in viewers only */
export interface Ownership {
  previouslyOwned: boolean;
  /** Calendar day, YYYY-MM-DD */
  acquisitionDate: string | null;
  notes: string | null;
  /** Whose copy it is, when not the owner's */
  contributor?: string | null;
}

/** A date or notes: a record worth keeping when the game goes */
export const hasHistory = (link: { acquisitionDate?: Date | null; notes?: string | null }) =>
  !!(link.acquisitionDate || link.notes);

/**
 * Take games out of a collection. The primary collection keeps a link with a
 * date or notes, as previously owned, and one already marked so; every other link is deleted. Returns the
 * number of links removed or marked as previously owned.
 */
export async function removeLinks(
  db: Prisma.TransactionClient,
  isPrimary: boolean,
  links: { id: string; removedAt: Date | null; acquisitionDate?: Date | null; notes?: string | null }[]
) {
  const kept = isPrimary ? links.filter((link) => link.removedAt || hasHistory(link)) : [];
  const gone = links.filter((link) => !kept.includes(link));
  let count = 0;
  for (const part of chunk(kept)) {
    // Those already marked keep their day
    const result = await db.collectionGame.updateMany({
      where: { id: { in: part.map((l) => l.id) }, ...OWNED },
      data: { removedAt: new Date() },
    });
    count += result.count;
  }
  for (const part of chunk(gone)) {
    const result = await db.collectionGame.deleteMany({ where: { id: { in: part.map((l) => l.id) } } });
    count += result.count;
  }
  return count;
}

export async function findPrimaryLink(gameId: string) {
  return prisma.collectionGame.findFirst({
    where: { gameId, collection: { isPrimary: true } },
  });
}

/** Null when the game was never in the primary collection */
export async function getOwnership(gameId: string): Promise<Ownership | null> {
  const link = await prisma.collectionGame.findFirst({
    where: { gameId, collection: { isPrimary: true } },
    include: { contributor: { select: { displayName: true } } },
  });
  return (
    link && {
      previouslyOwned: !!link.removedAt,
      acquisitionDate: link.acquisitionDate?.toISOString().slice(0, 10) ?? null,
      notes: link.notes,
      contributor: link.contributor?.displayName ?? null,
    }
  );
}
