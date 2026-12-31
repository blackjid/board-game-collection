import type { Prisma } from "@prisma/client";
import { HttpError } from "@/lib/http-error";
import { hasHistory } from "@/lib/ownership";
import prisma from "@/lib/prisma";
import { removeRulebookFiles } from "@/lib/rulebooks";

/** What goes with a game when it is deleted */
export interface GameDeletion {
  plays: number;
  /** Plays of other games that used it as an expansion: they stay, without it */
  asExpansion: number;
  /** Lists other than the main collection */
  lists: number;
  /** The names of those that are locked: the game leaves them too */
  lockedLists: string[];
  hasNotes: boolean;
  loans: number;
  rulebooks: number;
  hasHouseRules: boolean;
  /** Plays involved that someone else logged: only an admin may delete those */
  blockedBy: number;
}

interface Viewer {
  id: string;
  role: string;
}

async function read(db: Prisma.TransactionClient, id: string, user: Viewer): Promise<GameDeletion> {
  await db.game.findUniqueOrThrow({ where: { id }, select: { id: true } });
  const asExpansion = { gameId: { not: id }, expansionsUsed: { some: { gameId: id } } };
  const links = await db.collectionGame.findMany({
    where: { gameId: id },
    select: { acquisitionDate: true, notes: true, collection: { select: { name: true, isPrimary: true, isLocked: true } } },
  });
  return {
    plays: await db.gamePlay.count({ where: { gameId: id } }),
    asExpansion: await db.gamePlay.count({ where: asExpansion }),
    lists: links.filter((link) => !link.collection.isPrimary).length,
    lockedLists: links.filter((link) => link.collection.isLocked).map((link) => link.collection.name).sort(),
    hasNotes: links.some(hasHistory),
    loans: await db.loan.count({ where: { gameId: id } }),
    rulebooks: await db.rulebook.count({ where: { gameId: id } }),
    hasHouseRules: (await db.houseRules.count({ where: { gameId: id } })) > 0,
    blockedBy:
      user.role === "admin"
        ? 0
        : await db.gamePlay.count({
            where: {
              AND: [
                { OR: [{ gameId: id }, asExpansion] },
                // SQL's "not equal" leaves out nulls
                { OR: [{ loggedById: null }, { loggedById: { not: user.id } }] },
              ],
            },
          }),
  };
}

export const getGameDeletion = (id: string, user: Viewer) => read(prisma, id, user);

/**
 * Delete a game and, by cascade, its plays, list entries, notes and relations.
 * `plays` is the number the user agreed to lose. Finished picks keep their
 * results, without the game.
 */
export async function deleteGame(id: string, user: Viewer, plays: number) {
  const rulebooks = await prisma.$transaction(async (tx) => {
    const deletion = await read(tx, id, user);
    if (deletion.blockedBy > 0) {
      throw new HttpError("Only an admin can delete a game with plays logged by someone else", 403);
    }
    if (deletion.plays !== plays) {
      throw new HttpError("The plays of this game changed. Close this and try again.", 409);
    }
    // One being fetched right now is dropped by the queue itself
    await tx.scrapeJob.deleteMany({ where: { gameId: id, status: { not: "processing" } } });
    const books = await tx.rulebook.findMany({ where: { gameId: id }, select: { id: true } });
    await tx.game.delete({ where: { id } });
    return books.map((book) => book.id);
  });
  await removeRulebookFiles(rulebooks);
}
