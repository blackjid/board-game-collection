import type { Prisma } from "@prisma/client";
import { chunk } from "@/lib/chunk";
import { HttpError } from "@/lib/http-error";
import { OWNED } from "@/lib/ownership";

/** Games wanted, not owned: refuse those the collection already holds */
export async function assertNotOwned(db: Prisma.TransactionClient, gameIds: string[]) {
  const owned: string[] = [];
  for (const ids of chunk(gameIds)) {
    const links = await db.collectionGame.findMany({
      where: { gameId: { in: ids }, collection: { isPrimary: true }, ...OWNED },
      select: { game: { select: { name: true } } },
    });
    owned.push(...links.map((link) => link.game.name));
  }
  if (!owned.length) return;
  const more = owned.length > 3 ? ` and ${owned.length - 3} more` : "";
  throw new HttpError(
    `A wishlist holds games you don't own. Already in your collection: ${owned.slice(0, 3).join(", ")}${more}`,
    409
  );
}

/** These games joined the collection: they leave every wishlist, locked ones too */
export async function fulfilWishes(db: Prisma.TransactionClient, gameIds: string[]) {
  for (const ids of chunk(gameIds)) {
    await db.collectionGame.deleteMany({
      where: { gameId: { in: ids }, collection: { isWishlist: true } },
    });
  }
}
