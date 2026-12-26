import prisma from "./prisma";
import { HttpError } from "./http-error";
import type { PlayerData, CreatePlayerInput, UpdatePlayerInput, PlayerSearchResult } from "@/types/player";
import type { Player } from "@prisma/client";
import { playerNameKey } from "./player-name";

/**
 * Normalize a string for accent-insensitive search.
 * Removes diacritics (accents) and converts to lowercase.
 */
function normalizeForSearch(str: string | null): string {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Check if a player matches the search query (accent-insensitive)
 */
function playerMatchesQuery(player: { displayName: string; firstName: string | null; lastName: string | null }, query: string): boolean {
  const normalizedQuery = normalizeForSearch(query);
  return (
    normalizeForSearch(player.displayName).includes(normalizedQuery) ||
    normalizeForSearch(player.firstName).includes(normalizedQuery) ||
    normalizeForSearch(player.lastName).includes(normalizedQuery)
  );
}

/**
 * Transform Prisma Player to external PlayerData interface
 */
function transformPlayer(player: Player, playCount?: number): PlayerData {
  return {
    id: player.id,
    displayName: player.displayName,
    firstName: player.firstName,
    lastName: player.lastName,
    createdAt: player.createdAt,
    updatedAt: player.updatedAt,
    ...(playCount !== undefined && { playCount }),
  };
}

/**
 * Create a new player
 */
export async function createPlayer(input: CreatePlayerInput): Promise<PlayerData> {
  const player = await prisma.player.create({
    data: {
      displayName: input.displayName,
      firstName: input.firstName || null,
      lastName: input.lastName || null,
    },
  });

  return transformPlayer(player);
}

/**
 * Get a single player by ID
 */
export async function getPlayerById(playerId: string): Promise<PlayerData | null> {
  const player = await prisma.player.findUnique({
    where: { id: playerId },
  });

  if (!player) return null;

  // Get play count
  const playCount = await prisma.gamePlayPlayer.count({
    where: { playerId },
  });

  return transformPlayer(player, playCount);
}

/**
 * List all players with optional search and stats
 * Search is accent-insensitive (e.g., "Maria" matches "María")
 */
export async function listPlayers(search?: string): Promise<PlayerData[]> {
  // Fetch all players and filter in memory for accent-insensitive search
  const allPlayers = await prisma.player.findMany({
    orderBy: { displayName: "asc" },
  });

  // Filter by search query if provided (accent-insensitive)
  const players = search
    ? allPlayers.filter((player) => playerMatchesQuery(player, search))
    : allPlayers;

  // Count plays, not rows: old data can hold a player twice in one play
  const playerIds = players.map((p) => p.id);
  const appearances = await prisma.gamePlayPlayer.groupBy({
    by: ["playerId", "playId"],
    where: { playerId: { in: playerIds } },
  });

  const playCountMap = new Map<string | null, number>();
  for (const { playerId } of appearances) {
    playCountMap.set(playerId, (playCountMap.get(playerId) ?? 0) + 1);
  }

  return players.map((player) =>
    transformPlayer(player, playCountMap.get(player.id) || 0)
  );
}

/**
 * Search players for autocomplete (lightweight)
 * Search is accent-insensitive (e.g., "Maria" matches "María")
 */
export async function searchPlayers(query: string): Promise<PlayerSearchResult[]> {
  // Fetch all players and filter in memory for accent-insensitive search
  const allPlayers = await prisma.player.findMany({
    select: {
      id: true,
      displayName: true,
      firstName: true,
      lastName: true,
    },
    orderBy: { displayName: "asc" },
  });

  // Filter by query (accent-insensitive) and limit to 10 results. The player a
  // save would reuse for this name comes first, so the limit cannot hide them.
  const key = playerNameKey(query);
  const exact = (player: PlayerSearchResult) => Number(playerNameKey(player.displayName) === key);
  return allPlayers
    .filter((player) => playerMatchesQuery(player, query.trim()))
    .sort((a, b) => exact(b) - exact(a))
    .slice(0, 10);
}

/**
 * Update a player
 */
export async function updatePlayer(
  playerId: string,
  input: UpdatePlayerInput
): Promise<PlayerData> {
  const player = await prisma.player.update({
    where: { id: playerId },
    data: {
      ...(input.displayName !== undefined && { displayName: input.displayName }),
      ...(input.firstName !== undefined && { firstName: input.firstName || null }),
      ...(input.lastName !== undefined && { lastName: input.lastName || null }),
    },
  });

  // Get play count
  const playCount = await prisma.gamePlayPlayer.count({
    where: { playerId },
  });

  return transformPlayer(player, playCount);
}

/**
 * Merge player `fromId` into `intoId` and delete `fromId`. A play that had both
 * keeps one row, the winner if either won. Cannot be undone.
 */
export async function mergePlayers(fromId: string, intoId: string): Promise<{ plays: number }> {
  if (fromId === intoId) throw new Error("Cannot merge a player into itself");

  return prisma.$transaction(async (tx) => {
    const into = await tx.player.findUnique({ where: { id: intoId } });
    const from = await tx.player.findUnique({ where: { id: fromId } });
    if (!into || !from) throw new HttpError("Player not found", 404);

    // Both players' rows in every play that has the one being merged away
    const rows = await tx.gamePlayPlayer.findMany({
      where: {
        playerId: { in: [fromId, intoId] },
        play: { players: { some: { playerId: fromId } } },
      },
    });
    const byPlay = new Map<string, typeof rows>();
    for (const row of rows) {
      byPlay.set(row.playId, [...(byPlay.get(row.playId) ?? []), row]);
    }

    for (const playRows of byPlay.values()) {
      const [kept, ...extra] = [
        ...playRows.filter((row) => row.playerId === intoId),
        ...playRows.filter((row) => row.playerId === fromId),
      ];
      if (extra.length > 0) {
        await tx.gamePlayPlayer.deleteMany({ where: { id: { in: extra.map((row) => row.id) } } });
      }
      await tx.gamePlayPlayer.update({
        where: { id: kept.id },
        data: {
          playerId: intoId,
          name: into.displayName,
          isWinner: playRows.some((row) => row.isWinner),
        },
      });
    }

    // "Who brings what" follows the player too
    await tx.collectionGame.updateMany({
      where: { contributorId: fromId },
      data: { contributorId: intoId },
    });
    await tx.player.delete({ where: { id: fromId } });

    return { plays: byPlay.size };
  });
}

/**
 * Delete a player. Their past plays keep the name they have now, not the one
 * stored when each play was saved.
 */
export async function deletePlayer(playerId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const player = await tx.player.findUnique({ where: { id: playerId } });
    if (player) {
      await tx.gamePlayPlayer.updateMany({
        where: { playerId },
        data: { name: player.displayName },
      });
    }
    await tx.player.delete({ where: { id: playerId } });
  });
}

/**
 * Get play count for a player
 */
export async function getPlayCountForPlayer(playerId: string): Promise<number> {
  return prisma.gamePlayPlayer.count({
    where: { playerId },
  });
}

/**
 * Find player by exact displayName (for merging/deduplication)
 */
export async function findPlayerByDisplayName(displayName: string): Promise<PlayerData | null> {
  const player = await prisma.player.findFirst({
    where: { displayName: { equals: displayName } },
  });

  if (!player) return null;

  const playCount = await prisma.gamePlayPlayer.count({
    where: { playerId: player.id },
  });

  return transformPlayer(player, playCount);
}
