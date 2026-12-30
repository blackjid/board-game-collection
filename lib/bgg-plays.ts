import { getBggClient } from "@/lib/bgg";
import type { BggPlay } from "@/lib/bgg/types";
import { chunk } from "@/lib/chunk";
import { HttpError } from "@/lib/http-error";
import { dayKey } from "@/lib/play-day";
import { playerNameKey } from "@/lib/player-name";
import { createPlay } from "@/lib/plays";
import prisma from "@/lib/prisma";
import { enqueueScrapeMany } from "@/lib/scrape-queue";

export interface ListedBggPlay {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  game: string;
  /** BoardGameGeek can log several plays as one entry */
  count: number;
  players: string[];
  incomplete: boolean;
  /** The same game was logged here on that day: maybe the same play */
  maybeHere: boolean;
}

export interface BggPlaysPreview {
  /** Not imported before, the latest first */
  plays: ListedBggPlay[];
  /** The names in those plays, with the player each most likely is */
  people: { name: string; player: { id: string; displayName: string } | null }[];
  /** Entries imported before */
  here: number;
  /** Entries without a day: they cannot be imported */
  undated: number;
  /** False when BoardGameGeek sent only part of the log */
  complete: boolean;
}

/** An entry of several plays is stored as "123", "123-2", "123-3" */
const entryId = (bggPlayId: string) => bggPlayId.split("-")[0];

async function readLog(username: string) {
  const { plays, complete } = await getBggClient().getPlays(username);
  const imported = await prisma.gamePlay.findMany({
    where: { bggPlayId: { not: null } },
    select: { bggPlayId: true, players: { select: { name: true, playerId: true } } },
  });
  const done = new Set(imported.map((play) => entryId(play.bggPlayId!)));
  const fresh = plays.filter((play) => !done.has(play.id));
  return {
    complete,
    here: plays.length - fresh.length,
    undated: fresh.filter((play) => !play.date).length,
    plays: fresh.filter((play): play is BggPlay & { date: string } => !!play.date),
    imported,
  };
}

/** "game/day" of what was logged here, not imported */
async function loggedHere(gameIds: string[]) {
  const days = new Set<string>();
  for (const ids of chunk([...new Set(gameIds)])) {
    const plays = await prisma.gamePlay.findMany({
      where: { gameId: { in: ids }, bggPlayId: null },
      select: { gameId: true, playedAt: true },
    });
    for (const play of plays) days.add(`${play.gameId}/${dayKey(play.playedAt)}`);
  }
  return days;
}

/** Who each name was in the last import, else the one player called so here */
async function matchPeople(names: string[], imported: Awaited<ReturnType<typeof readLog>>["imported"]) {
  const players = await prisma.player.findMany({ select: { id: true, displayName: true } });
  const byId = new Map(players.map((player) => [player.id, player]));
  const byName = Map.groupBy(players, (player) => playerNameKey(player.displayName));
  // An imported row keeps the name BoardGameGeek had, next to the player chosen for it
  const before = new Map(
    imported.flatMap((play) => play.players).map((row) => [playerNameKey(row.name), row.playerId])
  );
  const unique = new Map(names.map((name) => [playerNameKey(name), name]));
  return [...unique]
    .map(([key, name]) => {
      const namesakes = byName.get(key) ?? [];
      const player = before.has(key)
        ? byId.get(before.get(key) ?? "")
        : namesakes.length === 1
          ? namesakes[0]
          : undefined;
      return { name, player: player ?? null };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** What a BoardGameGeek account logged that is not here. Changes nothing */
export async function previewBggPlays(username: string): Promise<BggPlaysPreview> {
  const { plays, here, undated, complete, imported } = await readLog(username);
  const logged = await loggedHere(plays.map((play) => play.game.id));
  return {
    plays: plays
      .map((play) => ({
        id: play.id,
        date: play.date,
        game: play.game.name,
        count: play.quantity,
        players: play.players.map((player) => player.name),
        incomplete: play.incomplete,
        maybeHere: logged.has(`${play.game.id}/${play.date}`),
      }))
      .sort((a, b) => b.date.localeCompare(a.date)),
    people: await matchPeople(plays.flatMap((play) => play.players.map((p) => p.name)), imported),
    here,
    undated,
    complete,
  };
}

/**
 * Save the chosen entries, all or none. `people` says which player a name is;
 * a name that is not in it stays a guest. A game unknown here is added with no
 * collection: it was played, not owned.
 */
export async function importBggPlays(
  userId: string,
  { username, ids, people }: { username: string; ids: string[]; people: Record<string, string> }
): Promise<{ plays: number; games: number }> {
  const log = await readLog(username);
  const wanted = new Set(ids);
  const chosen = log.plays.filter((play) => wanted.has(play.id));
  const playerOf = new Map(Object.entries(people).map(([name, id]) => [playerNameKey(name), id]));

  for (const play of chosen) {
    const seen = new Map<string, string>();
    for (const { name } of play.players) {
      const id = playerOf.get(playerNameKey(name));
      if (!id) continue;
      if (seen.has(id)) {
        throw new HttpError(
          `"${seen.get(id)}" and "${name}" played ${play.game.name} together on ${play.date}, so they cannot be the same person.`,
          400
        );
      }
      seen.set(id, name);
    }
  }

  const locations = new Map(
    (await prisma.savedLocation.findMany({ select: { id: true, name: true } })).map((location) => [
      playerNameKey(location.name),
      location,
    ])
  );
  const games = new Map(chosen.map((play) => [play.game.id, play.game]));

  const result = await prisma.$transaction(
    async (tx) => {
      const added = [];
      for (const { id, name, isExpansion } of games.values()) {
        if (await tx.game.findUnique({ where: { id }, select: { id: true } })) continue;
        added.push(await tx.game.create({ data: { id, name, isExpansion } }));
      }
      let plays = 0;
      for (const play of chosen) {
        const saved = play.location ? locations.get(playerNameKey(play.location)) : undefined;
        for (let n = 1; n <= play.quantity; n++) {
          await createPlay(
            tx,
            userId,
            {
              gameId: play.game.id,
              playedAt: `${play.date}T12:00:00.000Z`,
              location: saved?.name ?? play.location ?? undefined,
              savedLocationId: saved?.id,
              // The length is the entry's, not each play's
              duration: play.quantity === 1 ? (play.minutes ?? undefined) : undefined,
              notes: play.comments ?? undefined,
              players: play.players.map((player) => ({
                ...player,
                playerId: playerOf.get(playerNameKey(player.name)),
              })),
            },
            n === 1 ? play.id : `${play.id}-${n}`
          );
          plays++;
        }
      }
      return { plays, added };
    },
    { timeout: 120_000, maxWait: 10_000 }
  );

  // Their details can wait; the plays are saved either way
  if (result.added.length) {
    await enqueueScrapeMany(result.added).catch((error) =>
      console.error("[Import] Could not queue the added games:", error)
    );
  }
  return { plays: result.plays, games: result.added.length };
}
