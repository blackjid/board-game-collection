import { createHash, timingSafeEqual } from "crypto";
import prisma from "@/lib/prisma";

/**
 * Who may see which collections and games.
 * - Logged-in users (any role) see everything.
 * - Anonymous visitors see public collections, the primary collection, and the
 *   collection matching a share token they present.
 * - Share tokens themselves are only ever sent to those who may edit
 *   the collection (lib/roles.ts).
 */

interface ViewableCollection {
  isPublic: boolean;
  isPrimary: boolean;
  shareToken: string | null;
}

export interface Visibility {
  collectionIds: Set<string>;
  /** Games whose page may be opened, previously owned ones included */
  gameIds: Set<string>;
  /** Games that may be listed or counted as in a collection: not those only wished for */
  ownedIds: Set<string>;
}

/** Constant-time share token check */
export function isShareTokenValid(
  collection: Pick<ViewableCollection, "shareToken">,
  token: string | null | undefined
): boolean {
  if (!collection.shareToken || typeof token !== "string") return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(collection.shareToken), digest(token));
}

export function canViewCollection(
  collection: ViewableCollection,
  user: object | null | undefined,
  token?: string | null
): boolean {
  return (
    !!user ||
    collection.isPublic ||
    collection.isPrimary ||
    isShareTokenValid(collection, token)
  );
}

/**
 * Who sees "who brings what": logged-in users everything; holders of the list's
 * share token the names; everyone else nothing.
 */
export function contributorAccess(
  collection: Pick<ViewableCollection, "shareToken">,
  user: object | null | undefined,
  token?: string | null
): "full" | "name" | "none" {
  if (user) return "full";
  return isShareTokenValid(collection, token) ? "name" : "none";
}

export function redactContributors<
  T extends {
    contributorId?: string | null;
    contributor?: { id: string; displayName: string } | null;
  },
>(games: T[], access: ReturnType<typeof contributorAccess>): T[] {
  if (access === "full") return games;
  return games.map((game) => {
    const redacted = { ...game };
    const { contributor } = redacted;
    delete redacted.contributorId;
    delete redacted.contributor;
    return access === "name" && contributor
      ? ({ ...redacted, contributor: { displayName: contributor.displayName } } as unknown as T)
      : redacted;
  });
}

/**
 * The collections and games a viewer may see, or null when unrestricted
 * (logged in).
 */
export async function getVisibility(
  user: object | null | undefined,
  token?: string | null
): Promise<Visibility | null> {
  if (user) return null;

  const all = await prisma.collection.findMany({
    select: {
      id: true,
      isPublic: true,
      isPrimary: true,
      shareToken: true,
      isWishlist: true,
    },
  });
  const viewable = all.filter((c) => canViewCollection(c, user, token));
  const collectionIds = new Set(viewable.map((c) => c.id));

  const memberships = await prisma.collectionGame.findMany({
    where: { collectionId: { in: [...collectionIds] } },
    select: { gameId: true, removedAt: true, collectionId: true },
  });
  const gameIds = new Set(memberships.map((m) => m.gameId));
  const wishlists = new Set(viewable.filter((c) => c.isWishlist).map((c) => c.id));
  const ownedIds = new Set(
    memberships.filter((m) => !m.removedAt && !wishlists.has(m.collectionId)).map((m) => m.gameId)
  );

  // Smart lists store no games, and need none added here: their rules select
  // from the home page's games, which everyone may see (lib/smart-lists.ts)
  return { collectionIds, gameIds, ownedIds };
}
