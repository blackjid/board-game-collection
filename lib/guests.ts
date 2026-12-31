// Guests: names in plays that belong to no tracked player. People are told apart
// by name only, so everyone called "Sam" is one guest until someone says otherwise.
import prisma from "./prisma";
import { HttpError } from "./http-error";
import { getPlayerLabels } from "./player-labels";
import { playerNameKey } from "./player-name";
import type { GuestData, TrackGuestInput } from "@/types/player";

/** All guests, who played most first; with `only`, just the one of that name */
export async function listGuests(only?: string): Promise<GuestData[]> {
  const [rows, players, labels] = await Promise.all([
    prisma.gamePlayPlayer.findMany({
      where: { playerId: null },
      select: {
        id: true,
        name: true,
        play: {
          select: {
            id: true,
            playedAt: true,
            game: { select: { name: true } },
            players: { select: { id: true, name: true, playerId: true }, orderBy: { createdAt: "asc" } },
          },
        },
      },
      orderBy: [{ play: { playedAt: "desc" } }, { id: "asc" }],
    }),
    prisma.player.findMany({ select: { id: true, displayName: true } }),
    getPlayerLabels(),
  ]);

  const guests = new Map<string, GuestData>();
  const wanted = only === undefined ? undefined : playerNameKey(only);
  for (const { id, name, play } of rows) {
    const key = playerNameKey(name);
    if (!key || (wanted !== undefined && key !== wanted)) continue;
    let guest = guests.get(key);
    if (!guest) {
      guest = {
        key,
        name: name.trim(), // as written last
        plays: [],
        namesakes: players
          .filter((p) => playerNameKey(p.displayName) === key)
          .map((p) => ({ id: p.id, name: labels.get(p.id) ?? p.displayName })),
      };
      guests.set(key, guest);
    }
    guest.plays.push({
      rowId: id,
      playedAt: play.playedAt,
      gameName: play.game.name,
      others: play.players
        .filter((p) => p.id !== id)
        .map((p) => (p.playerId && labels.get(p.playerId)) || p.name),
    });
  }
  return [...guests.values()].sort(
    (a, b) => b.plays.length - a.plays.length || a.name.localeCompare(b.name)
  );
}

/**
 * Turn guests into tracked players, all or none. Only the link is written: the row
 * keeps the name it had, which is how a later import knows who it was. A play where
 * the player would be listed twice keeps its guest, and is counted in `skipped`.
 */
export async function trackGuests(
  guests: TrackGuestInput[]
): Promise<{ players: number; plays: number; skipped: number }> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.gamePlayPlayer.findMany({
      where: { playerId: null },
      select: { id: true, name: true, playId: true },
      orderBy: { createdAt: "asc" },
    });
    const known = await tx.player.findMany({ select: { id: true, displayName: true } });

    let plays = 0;
    let skipped = 0;
    for (const { name, playerId, rowIds } of guests) {
      const key = playerNameKey(name);
      const chosen = rowIds && new Set(rowIds);
      const own = rows.filter((r) => playerNameKey(r.name) === key && (!chosen || chosen.has(r.id)));
      if (own.length === 0) throw new HttpError(`"${name.trim()}" is no longer a guest. Reload the page.`, 409);

      if (playerId && !known.some((p) => p.id === playerId)) {
        throw new HttpError("That player no longer exists. Pick them again.", 409);
      }
      // Never guess: undefined means nobody was asked
      if (playerId === undefined && known.some((p) => playerNameKey(p.displayName) === key)) {
        throw new HttpError(`There is already a player named "${name.trim()}". Choose who it is.`, 409);
      }

      const inPlay = new Map<string, number>();
      for (const row of own) inPlay.set(row.playId, (inPlay.get(row.playId) ?? 0) + 1);
      const has = playerId
        ? await tx.gamePlayPlayer.findMany({ where: { playerId }, select: { playId: true } })
        : [];
      const taken = new Set(has.map((r) => r.playId));
      const linked = own.filter((r) => inPlay.get(r.playId) === 1 && !taken.has(r.playId));
      skipped += own.length - linked.length;
      if (linked.length === 0) {
        throw new HttpError(
          playerId
            ? `That player is already in every play of "${name.trim()}"`
            : `"${name.trim()}" is twice in the same play. Rename one of them there first.`,
          409
        );
      }

      const id = playerId ?? (await tx.player.create({ data: { displayName: name.trim() } })).id;
      await tx.gamePlayPlayer.updateMany({
        where: { id: { in: linked.map((r) => r.id) } },
        data: { playerId: id },
      });
      plays += linked.length;
    }
    return { players: guests.length, plays, skipped };
  });
}
