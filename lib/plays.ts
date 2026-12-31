import { parseJsonArray } from "@/lib/json-array";
import prisma from "./prisma";
import { decodeCursor, encodeCursor } from "./cursor";
import { PlayError } from "./play-error";
import { applyOutcome, type PlayOutcome } from "./play-result";
import { playerNameKey } from "./player-name";
import { getMilestones } from "./play-milestones";
import { getPlayerLabels } from "./player-labels";
import type {
  GamePlayData,
  GamePlayPage,
  GamePlayPlayerInput,
  CreateGamePlayInput,
  UpdateGamePlayInput,
} from "@/types/play";
import type { Prisma, GamePlay, GamePlayPlayer, GamePlayExpansion, Game, User, SavedLocation } from "@prisma/client";

type PrismaExpansionUsed = GamePlayExpansion & {
  game: Pick<Game, "id" | "name" | "thumbnail">;
};

type PrismaGamePlay = GamePlay & {
  players?: PrismaPlayer[];
  expansionsUsed?: PrismaExpansionUsed[];
  game?: Pick<Game, "id" | "name" | "thumbnail"> | null;
  loggedBy?: Pick<User, "id" | "name"> | null;
  savedLocation?: SavedLocation | Pick<SavedLocation, "id" | "name"> | null;
};

type PrismaPlayer = Pick<GamePlayPlayer, "id" | "name" | "playerId" | "isWinner" | "score" | "team"> & {
  player?: { displayName: string } | null;
};

/**
 * Transform Prisma SavedLocation to external interface
 */
function transformSavedLocation(
  location: SavedLocation | Pick<SavedLocation, "id" | "name">
): GamePlayData["savedLocation"] {
  // List queries select only id and name: coordinates stay on the server
  if (!("latitude" in location)) {
    return { id: location.id, name: location.name };
  }
  return {
    id: location.id,
    name: location.name,
    latitude: location.latitude,
    longitude: location.longitude,
    createdAt: location.createdAt,
    updatedAt: location.updatedAt,
  };
}

/**
 * Transform Prisma GamePlay to external GamePlayData interface
 */
function transformGamePlay(play: PrismaGamePlay): GamePlayData {
  return {
    id: play.id,
    gameId: play.gameId,
    loggedById: play.loggedById,
    playedAt: play.playedAt,
    location: play.location,
    savedLocationId: play.savedLocationId,
    duration: play.duration,
    notes: play.notes,
    outcome: play.outcome as PlayOutcome,
    players: play.players?.map((p: PrismaPlayer) => ({
      id: p.id,
      // The linked player's current name, so renames reach past plays
      name: p.player?.displayName ?? p.name,
      playerId: p.playerId,
      isWinner: p.isWinner,
      score: p.score,
      team: p.team,
    })) || [],
    expansionsUsed: play.expansionsUsed?.map((e) => ({
      id: e.game.id,
      name: e.game.name,
      thumbnail: e.game.thumbnail,
    })) || [],
    game: play.game ? {
      id: play.game.id,
      name: play.game.name,
      thumbnail: play.game.thumbnail,
    } : undefined,
    loggedBy: play.loggedBy ? {
      id: play.loggedBy.id,
      name: play.loggedBy.name,
    } : undefined,
    savedLocation: play.savedLocation ? transformSavedLocation(play.savedLocation) : null,
  };
}

/**
 * Parse a client-supplied play date, rejecting anything that isn't one
 */
function parsePlayedAt(value: Date | string): Date {
  const date = new Date(value);
  if (value === null || Number.isNaN(date.getTime())) {
    throw new Error("Invalid date");
  }
  return date;
}

/** What every query returns; list queries leave out location coordinates */
const playInclude = {
  players: { include: { player: { select: { displayName: true } } } },
  expansionsUsed: {
    include: { game: { select: { id: true, name: true, thumbnail: true } } },
  },
  game: { select: { id: true, name: true, thumbnail: true } },
  loggedBy: { select: { id: true, name: true } },
  savedLocation: true,
} satisfies Prisma.GamePlayInclude;

/**
 * The player rows to store for a play. Tracked names are matched to a player
 * (ignoring case, not accents) or create one. Throws PlayError for a player
 * listed twice or one that no longer exists.
 * Run inside the transaction that saves the play.
 */
async function resolvePlayers(tx: Prisma.TransactionClient, players: GamePlayPlayerInput[]) {
  const ids = players.flatMap((p) => p.playerId || []);
  const tracking = players.some((p) => !p.playerId && p.track);
  // Names are compared in JS (SQLite only folds ASCII case), so read everyone
  const known =
    ids.length > 0 || tracking
      ? await tx.player.findMany({
          ...(!tracking && { where: { id: { in: ids } } }),
          select: { id: true, displayName: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        })
      : [];
  const byId = new Map(known.map((player) => [player.id, player]));
  const byName = new Map<string, (typeof known)[number]>();
  // Different people can share a name: never guess which one was meant
  const shared = new Set<string>();
  for (const player of known) {
    const key = playerNameKey(player.displayName);
    if (byName.has(key)) shared.add(key);
    byName.set(key, player);
  }

  const rows: {
    name: string;
    playerId: string | null;
    isWinner: boolean;
    score: number | null | undefined;
    team: string | null | undefined;
  }[] = [];
  const listed = new Set<string>();
  for (const input of players) {
    let name = input.name;
    let player: (typeof known)[number] | undefined;
    if (input.playerId) {
      player = byId.get(input.playerId);
      if (!player) throw new PlayError("That player no longer exists. Pick them again.", 409);
    } else if (input.track) {
      const key = playerNameKey(name);
      if (shared.has(key)) {
        throw new PlayError(
          `There is more than one player named "${name.trim()}". Pick the right one from the list.`,
          400
        );
      }
      player = byName.get(key);
      if (!player) {
        player = await tx.player.create({ data: { displayName: name.trim() } });
        byName.set(key, player);
      }
      name = player.displayName;
    }
    if (player) {
      if (listed.has(player.id)) {
        throw new PlayError(
          `"${player.displayName}" is listed twice. Remove one of the two. If they are different people, use a different name for one.`,
          400
        );
      }
      listed.add(player.id);
    }
    rows.push({
      name,
      playerId: player?.id ?? null,
      isWinner: input.isWinner ?? false,
      score: input.score,
      team: input.team === undefined ? undefined : input.team?.trim() || null,
    });
  }
  return rows;
}

type PlayerRows = Awaited<ReturnType<typeof resolvePlayers>>;

/**
 * The rows to store. An edit replaces them all, so a score or team that was not
 * sent is taken from the player's old row. Winners follow the result type.
 */
function finishPlayers(
  outcome: string | null,
  rows: PlayerRows,
  old: PrismaPlayer[] = []
) {
  if (outcome !== "team" && rows.some((row) => row.team)) {
    throw new PlayError("Teams need the team result type", 400);
  }
  // By id first, so that a namesake cannot take a tracked player's old row
  const unclaimed = [...old];
  const claim = (same: (o: PrismaPlayer) => boolean) => {
    const at = unclaimed.findIndex(same);
    return at < 0 ? undefined : unclaimed.splice(at, 1)[0];
  };
  const byId = rows.map((row) =>
    row.playerId ? claim((o) => o.playerId === row.playerId) : undefined
  );
  return applyOutcome(
    outcome,
    rows.map((row, i) => {
      const before =
        byId[i] ??
        claim(
          (o) =>
            !(row.playerId && o.playerId) &&
            playerNameKey(o.player?.displayName ?? o.name) === playerNameKey(row.name)
        );
      return {
        ...row,
        score: row.score === undefined ? (before?.score ?? null) : row.score,
        team: outcome !== "team" ? null : row.team === undefined ? (before?.team ?? null) : row.team,
      };
    })
  );
}

/**
 * The session to link a new play to; null if it is gone, which must not stop the
 * play from being logged. Only a finished session that had the game can be
 * linked, once per game.
 */
async function unloggedSessionId(tx: Prisma.TransactionClient, code: string, gameId: string) {
  const session = await tx.pickSession.findUnique({
    where: { code: code.toUpperCase() },
    select: { id: true, status: true, gameIdsJson: true },
  });
  if (!session) return null;
  if (session.status !== "completed") {
    throw new PlayError("That pick session has not finished yet", 400);
  }
  if (!parseJsonArray(session.gameIdsJson).includes(gameId)) {
    throw new PlayError("That game was not part of the pick session", 400);
  }
  if (await tx.gamePlay.findFirst({ where: { pickSessionId: session.id, gameId } })) {
    throw new PlayError("This game was already logged from this session", 409);
  }
  return session.id;
}

/** Create a play within a transaction. `bggPlayId` is where an imported one comes from */
export async function createPlay(
  tx: Prisma.TransactionClient,
  userId: string,
  input: CreateGamePlayInput,
  bggPlayId: string | null = null
) {
  return tx.gamePlay.create({
    data: {
      pickSessionId: input.sessionCode
        ? await unloggedSessionId(tx, input.sessionCode, input.gameId)
        : null,
      clientId: input.clientId || null,
      bggPlayId,
      gameId: input.gameId,
      loggedById: userId,
      playedAt: input.playedAt ? parsePlayedAt(input.playedAt) : new Date(),
      location: input.location || null,
      savedLocationId: input.savedLocationId || null,
      duration: input.duration || null,
      notes: input.notes || null,
      outcome: input.outcome ?? null,
      players: {
        create: finishPlayers(input.outcome ?? null, await resolvePlayers(tx, input.players)),
      },
      expansionsUsed: input.expansionIds && input.expansionIds.length > 0
        ? {
            create: input.expansionIds.map(gameId => ({ gameId })),
          }
        : undefined,
    },
    include: playInclude,
  });
}

/**
 * Create a new game play record
 */
export async function createGamePlay(
  userId: string,
  input: CreateGamePlayInput
): Promise<GamePlayData> {
  return transformGamePlay(await prisma.$transaction((tx) => createPlay(tx, userId, input)));
}

/** The play this user already logged under a device's id */
async function findSentPlay(userId: string, clientId: string): Promise<GamePlayData | null> {
  const play = await prisma.gamePlay.findUnique({ where: { clientId }, include: playInclude });
  if (!play) return null;
  if (play.loggedById !== userId) throw new PlayError("Someone else logged this play", 409);
  return transformGamePlay(play);
}

/**
 * Create a play, unless an earlier try with its `clientId` did: a device whose
 * connection failed cannot know, and sends it again
 */
export async function logPlayOnce(
  userId: string,
  input: CreateGamePlayInput & { clientId: string }
): Promise<{ play: GamePlayData; repeated: boolean }> {
  const sent = await findSentPlay(userId, input.clientId);
  if (sent) return { play: sent, repeated: true };
  try {
    return { play: await createGamePlay(userId, input), repeated: false };
  } catch (error) {
    // The earlier try may have ended just now
    const play = await findSentPlay(userId, input.clientId);
    if (!play) throw error;
    return { play, repeated: true };
  }
}

/**
 * Get a single game play by ID
 */
export async function getGamePlayById(playId: string): Promise<GamePlayData | null> {
  const play = await prisma.gamePlay.findUnique({
    where: { id: playId },
    include: playInclude,
  });

  if (!play) return null;
  return transformGamePlay(play);
}

export interface PlayFilters {
  gameId?: string;
  /** With `gameId`: plays that used it as an expansion too */
  orAsExpansion?: boolean;
  userId?: string;
  /** A tracked player who took part */
  playerId?: string;
  /** The first moment that counts */
  from?: Date;
  /** The first that does not */
  before?: Date;
}

export function playsWhere({ gameId, orAsExpansion, userId, playerId, from, before }: PlayFilters): Prisma.GamePlayWhereInput {
  return {
    ...(gameId &&
      (orAsExpansion ? { AND: { OR: [{ gameId }, { expansionsUsed: { some: { gameId } } }] } } : { gameId })),
    ...(userId && { loggedById: userId }),
    ...(playerId && { players: { some: { playerId } } }),
    ...((from || before) && { playedAt: { gte: from, lt: before } }),
  };
}

/**
 * List game plays with optional filters, newest first
 */
export async function listGamePlays(
  filters?: PlayFilters & { limit?: number; cursor?: string }
): Promise<GamePlayData[]> {
  const after = filters?.cursor ? decodeCursor(filters.cursor) : null;
  const plays = await prisma.gamePlay.findMany({
    where: {
      ...playsWhere(filters ?? {}),
      ...(after && {
        OR: [
          { playedAt: { lt: after.date } },
          { playedAt: after.date, id: { lt: after.id } },
        ],
      }),
    },
    include: { ...playInclude, savedLocation: { select: { id: true, name: true } } },
    orderBy: [{ playedAt: "desc" }, { id: "desc" }],
    take: filters?.limit || 100,
  });

  const items = plays.map(transformGamePlay);
  const tracked = items.flatMap((play) => play.players).filter((p) => p.playerId);
  if (tracked.length > 0) {
    const labels = await getPlayerLabels();
    // Oldest player first, so a filter does not change anyone's colour
    const colors = new Map([...labels.keys()].map((id, i) => [id, i]));
    for (const player of tracked) {
      player.color = colors.get(player.playerId!);
      const label = labels.get(player.playerId!);
      if (label && label !== player.name) player.label = label;
    }
  }
  return items;
}

/**
 * One page of plays, with the cursor of the next and the count of all matches
 */
export async function getGamePlaysPage(
  filters: PlayFilters & { limit: number; cursor?: string }
): Promise<GamePlayPage> {
  const { limit } = filters;
  const [plays, total] = await Promise.all([
    // One extra row tells whether there is a next page
    listGamePlays({ ...filters, limit: limit + 1 }),
    prisma.gamePlay.count({ where: playsWhere(filters) }),
  ]);
  const items = plays.slice(0, limit);
  const milestones = await getMilestones(items.map((play) => play.gameId));
  for (const play of items) {
    const its = milestones.get(play.id);
    if (its) play.milestones = its;
  }
  const last = items[items.length - 1];
  return {
    items,
    total,
    nextCursor: plays.length > limit ? encodeCursor(last.playedAt, last.id) : null,
  };
}

/**
 * Update a game play record
 * Admins can edit any play, regular users can only edit their own
 */
export async function updateGamePlay(
  playId: string,
  userId: string,
  input: UpdateGamePlayInput,
  isAdmin: boolean = false
): Promise<GamePlayData> {
  // First verify ownership (admins can edit any play)
  const existingPlay = await prisma.gamePlay.findUnique({
    where: { id: playId },
  });

  if (!existingPlay) {
    throw new Error("Play not found");
  }

  if (!isAdmin && existingPlay.loggedById !== userId) {
    throw new Error("Unauthorized: You can only edit your own plays");
  }

  // One transaction: if anything fails, the existing players and expansions are
  // kept and no new player is left behind
  const play = await prisma.$transaction(async (tx) => {
    // What a client that sends no result type or scores must not lose
    const before = input.players
      ? await tx.gamePlay.findUnique({
          where: { id: playId },
          select: {
            outcome: true,
            players: { ...playInclude.players, orderBy: { createdAt: "asc" } },
          },
        })
      : null;
    const outcome = input.outcome !== undefined ? input.outcome : (before?.outcome ?? null);

    return tx.gamePlay.update({
      where: { id: playId },
      data: {
        ...(input.playedAt !== undefined && { playedAt: parsePlayedAt(input.playedAt) }),
        ...(input.location !== undefined && { location: input.location || null }),
        ...(input.savedLocationId !== undefined && { savedLocationId: input.savedLocationId || null }),
        ...(input.duration !== undefined && { duration: input.duration || null }),
        ...(input.notes !== undefined && { notes: input.notes || null }),
        ...(input.outcome !== undefined && { outcome: input.outcome }),
        ...(input.players && {
          players: {
            deleteMany: {},
            create: finishPlayers(outcome, await resolvePlayers(tx, input.players), before?.players),
          },
        }),
        ...(input.expansionIds !== undefined && {
          expansionsUsed: {
            deleteMany: {},
            create: input.expansionIds.map(gameId => ({ gameId })),
          },
        }),
      },
      include: playInclude,
    });
  });

  return transformGamePlay(play);
}

/**
 * Delete a game play record
 * Admins can delete any play, regular users can only delete their own
 */
export async function deleteGamePlay(playId: string, userId: string, isAdmin: boolean = false): Promise<void> {
  // First verify ownership (admins can delete any play)
  const existingPlay = await prisma.gamePlay.findUnique({
    where: { id: playId },
  });

  if (!existingPlay) {
    throw new Error("Play not found");
  }

  if (!isAdmin && existingPlay.loggedById !== userId) {
    throw new Error("Unauthorized: You can only delete your own plays");
  }

  await prisma.gamePlay.delete({
    where: { id: playId },
  });
}
