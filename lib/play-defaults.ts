// What the Log Play dialog can fill in by itself. Names tracked players: only
// ever serve it to signed-in users.
import prisma from "./prisma";
import { getPlayerLabels } from "./player-labels";
import { playerNameKey } from "./player-name";
import { getPlayerIdOfUser } from "./players";
import type { PlayDefaults, PrefillPlayer } from "@/types/play";

const RECENT_PLAYS = 30;
const MAX_RECENT_PLAYERS = 8;

interface KnownPlayer {
  id: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
}

function guest(name: string): PrefillPlayer {
  return { name, playerId: null, isGuest: true };
}

function linked(player: KnownPlayer, labels: Map<string, string>): PrefillPlayer {
  const label = labels.get(player.id);
  return {
    name: player.displayName,
    playerId: player.id,
    isGuest: false,
    ...(label !== player.displayName && { label }),
  };
}

/**
 * Who the typed names of a session are. A name is linked only if exactly one
 * tracked player answers to it (display or full name) and no other typed name
 * means the same player. Several candidates are left for the user to choose
 * from; an unknown name is a guest.
 */
export function matchSessionPlayers(
  names: string[],
  players: KnownPlayer[],
  labels: Map<string, string>,
  playCounts: Map<string, number> = new Map()
): PrefillPlayer[] {
  const matches = names.map((name) => {
    const key = playerNameKey(name);
    return players.filter((p) =>
      [p.displayName, [p.firstName, p.lastName].filter(Boolean).join(" ")].some(
        (known) => playerNameKey(known) === key
      )
    );
  });
  const claims = new Map<string, number>();
  for (const found of matches) {
    if (found.length === 1) claims.set(found[0].id, (claims.get(found[0].id) ?? 0) + 1);
  }

  return names.map((name, i) => {
    const found = matches[i];
    if (found.length === 0) return guest(name);
    if (found.length === 1 && claims.get(found[0].id) === 1) return linked(found[0], labels);
    return {
      name,
      playerId: null,
      isGuest: false,
      choices: found.map((p) => ({
        playerId: p.id,
        name: p.displayName,
        label: labels.get(p.id) ?? p.displayName,
        plays: playCounts.get(p.id) ?? 0,
      })),
    };
  });
}

export async function getPlayDefaults(sessionCode?: string, userId?: string): Promise<PlayDefaults> {
  const [plays, players, labels, session, you] = await Promise.all([
    prisma.gamePlay.findMany({
      orderBy: [{ playedAt: "desc" }, { createdAt: "desc" }],
      take: RECENT_PLAYS,
      select: {
        location: true,
        savedLocationId: true,
        players: { select: { name: true, playerId: true }, orderBy: { createdAt: "asc" } },
      },
    }),
    prisma.player.findMany({
      select: { id: true, displayName: true, firstName: true, lastName: true },
    }),
    getPlayerLabels(),
    sessionCode
      ? prisma.pickSession.findUnique({
          where: { code: sessionCode.toUpperCase() },
          select: {
            players: { select: { name: true }, orderBy: { joinedAt: "asc" } },
            plays: { select: { gameId: true } },
          },
        })
      : null,
    userId ? getPlayerIdOfUser(userId) : null,
  ]);

  const byId = new Map(players.map((p) => [p.id, p]));
  const toPrefill = (row: { name: string; playerId: string | null }) => {
    const player = row.playerId ? byId.get(row.playerId) : undefined;
    return player ? linked(player, labels) : guest(row.name);
  };

  // Whoever logs the play comes first
  const recentIds = new Set([
    ...(you ? [you] : []),
    ...plays.flatMap((play) => play.players.flatMap((p) => p.playerId ?? [])),
  ]);
  const last = plays[0];
  const names = session?.players.map((p) => p.name) ?? [];
  // Play counts only help to choose between namesakes
  const counts = new Map<string, number>();
  if (names.length > 0) {
    const rows = await prisma.gamePlayPlayer.groupBy({
      by: ["playerId", "playId"],
      where: { playerId: { not: null } },
    });
    for (const { playerId } of rows) counts.set(playerId!, (counts.get(playerId!) ?? 0) + 1);
  }

  return {
    recentPlayers: [...recentIds]
      .flatMap((id) => byId.get(id) ?? [])
      .slice(0, MAX_RECENT_PLAYERS)
      .map((p) => ({ ...linked(p, labels), ...(p.id === you && { isYou: true }) })),
    lastGroup: last?.players.map(toPrefill) ?? [],
    lastLocation: last?.location
      ? { location: last.location, savedLocationId: last.savedLocationId }
      : null,
    sessionPlayers: matchSessionPlayers(names, players, labels, counts),
    loggedGameIds: session?.plays.map((p) => p.gameId) ?? [],
  };
}
