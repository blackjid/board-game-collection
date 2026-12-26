// Collaborative pick sessions: player identity, state transitions and results.
//
// A player proves who they are with a random secret kept in an httpOnly cookie
// (one per session code); only its hash is stored. The player id is public and
// only selects which of the browser's secrets to act as.
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "socket.io";
import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { HttpError } from "./http-error";
import { SlidingWindow, WINDOW_MS } from "./rate-limit";
import type { ServerToClientEvents, SessionInfo, PlayerInfo } from "./socket-events";

type Db = Prisma.TransactionClient;

export const DECISIONS = ["like", "skip", "pick"] as const;
export type Decision = (typeof DECISIONS)[number];

const MAX_PLAYERS_PER_BROWSER = 20;
const MAX_NAME_LENGTH = 30;
export const MAX_PLAYERS_PER_SESSION = 50;
export const MAX_SESSION_GAMES = 5000;

/** Sessions created per 15 minutes, by address; or by everyone if it is unknown */
export const CREATIONS_PER_IP = 30;
export const CREATIONS_WITHOUT_IP = 300;
/** All guests together, however many addresses they come from */
export const CREATIONS_ALL_GUESTS = 600;

const DAY_MS = 24 * 60 * 60 * 1000;
// Rejoining renews the player cookie, so a week-old session can still be resumed:
// only give up after a month with no start, join or vote
const ABANDONED_MS = 30 * DAY_MS;

/** Trimmed and capped player name; empty if there is none. */
export function cleanName(name: unknown): string {
  return typeof name === "string" ? name.trim().slice(0, MAX_NAME_LENGTH).trim() : "";
}

export class PickError extends HttpError {}

// ============================================================================
// Secrets and cookies
// ============================================================================

export function pickCookieName(code: string): string {
  return `pick_${code.toUpperCase()}`;
}

export function parseSecrets(cookieValue: string | undefined): string[] {
  return cookieValue?.split(".").filter(Boolean) ?? [];
}

/** Read a session's secrets from a raw Cookie header (Socket.IO handshake). */
export function secretsFromHeader(header: string | undefined, code: string): string[] {
  const prefix = `${pickCookieName(code)}=`;
  const pair = header?.split(";").map((c) => c.trim()).find((c) => c.startsWith(prefix));
  return parseSecrets(pair?.slice(prefix.length));
}

/** New cookie value with `secret` first; several players can share a browser. */
export function cookieValue(secret: string, existing: string[]): string {
  // Never evicts: joinSession refuses new players once the browser is full
  return [secret, ...existing.filter((s) => s !== secret)].join(".");
}

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function newSecret() {
  const secret = randomBytes(24).toString("base64url");
  return { secret, secretHash: hashSecret(secret) };
}

/**
 * The player of this session that the secrets prove: the one with `playerId`,
 * or without it the one for the most recent secret.
 */
function matchPlayer<P extends { id: string; secretHash: string | null }>(
  players: P[],
  secrets: string[],
  playerId?: string
): P | undefined {
  for (const secret of secrets) {
    const hash = hashSecret(secret);
    const player = players.find((p) => p.secretHash === hash);
    if (player && (!playerId || player.id === playerId)) return player;
  }
}

async function findSession(db: Db, code: string) {
  const session = await db.pickSession.findUnique({
    where: { code: code.toUpperCase() },
    include: { players: { orderBy: { joinedAt: "asc" } } },
  });
  if (!session) throw new PickError("Session not found", 404);
  return session;
}

async function authenticate(db: Db, code: string, secrets: string[], playerId?: string) {
  const session = await findSession(db, code);
  const player = matchPlayer(session.players, secrets, playerId);
  if (!player) throw new PickError("You are not a player in this session", 401);
  return { session, player };
}

/** Like authenticate, but returns null for a visitor who isn't a player. */
export async function findMember(code: string, secrets: string[], playerId?: string) {
  const session = await prisma.pickSession.findUnique({
    where: { code: code.toUpperCase() },
    include: { players: true },
  });
  const player = session && matchPlayer(session.players, secrets, playerId);
  return player ? { playerId: player.id, isHost: player.isHost } : null;
}

export async function isHostPlayer(playerId: string): Promise<boolean> {
  return !!(await prisma.pickSessionPlayer.findFirst({
    where: { id: playerId, isHost: true },
    select: { id: true },
  }));
}

// ============================================================================
// Public state
// ============================================================================

function toPlayerInfo(p: {
  id: string;
  name: string;
  isHost: boolean;
  status: string;
  progress: number;
}): PlayerInfo {
  return {
    id: p.id,
    name: p.name,
    isHost: p.isHost,
    status: p.status === "done" ? "done" : "picking",
    progress: p.progress,
  };
}

export async function getSnapshot(code: string): Promise<SessionInfo> {
  const session = await findSession(prisma, code);
  return {
    code: session.code,
    hostName: session.hostName,
    status: session.status as SessionInfo["status"],
    startedAt: session.startedAt?.toISOString() ?? null,
    totalGames: (JSON.parse(session.gameIdsJson) as string[]).length,
    players: session.players.map(toPlayerInfo),
  };
}

/** Send the current state to the session's room. Never fails the caller. */
export async function broadcastSession(code: string): Promise<SessionInfo | null> {
  try {
    const snapshot = await getSnapshot(code);
    const { io } = globalThis as unknown as { io?: Server<never, ServerToClientEvents> };
    io?.to(snapshot.code).emit("session-update", snapshot);
    return snapshot;
  } catch (error) {
    console.error("Error broadcasting session:", error);
    return null;
  }
}

export async function votedGameIds(playerId: string): Promise<string[]> {
  const votes = await prisma.pickSessionVote.findMany({
    where: { playerId },
    select: { gameId: true },
  });
  return votes.map((v) => v.gameId);
}

// ============================================================================
// Creation limit and clean-up
// ============================================================================

function createWindows() {
  return {
    ip: new SlidingWindow(CREATIONS_PER_IP),
    guests: new SlidingWindow(CREATIONS_ALL_GUESTS),
  };
}

// Route handlers can be bundled separately; share one state per process
const globalForCreations = globalThis as unknown as {
  pickCreations?: ReturnType<typeof createWindows>;
};
const creations = (globalForCreations.pickCreations ??= createWindows());

export function resetCreationLimiter() {
  Object.values(creations).forEach((w) => w.clear());
}

/** Count one new guest session; throws a 429 once there have been too many */
export function takeCreationSlot(ip: string | null, now = Date.now()) {
  const limits: [SlidingWindow, string, number][] = ip
    ? [
        [creations.ip, ip, CREATIONS_PER_IP],
        [creations.guests, "all", CREATIONS_ALL_GUESTS],
      ]
    : [[creations.guests, "all", CREATIONS_WITHOUT_IP]];

  for (const [window, key, limit] of limits) {
    const recent = window.recent(key, now);
    if (recent.length >= limit) {
      const freeAt = recent[recent.length - limit] + WINDOW_MS;
      const minutes = Math.max(1, Math.ceil((freeAt - now) / 60_000));
      throw new PickError(`Too many new sessions. Try again in ${minutes} minutes.`, 429);
    }
  }
  limits.forEach(([window, key]) => window.add(key, now));
}

/**
 * Drop abandoned sessions (players and votes cascade). Finished sessions are
 * history and are never deleted.
 */
export async function expireOldSessions(now = Date.now()) {
  const cutoff = new Date(now - ABANDONED_MS);
  await prisma.pickSession.deleteMany({
    where: {
      status: "active",
      createdAt: { lt: cutoff },
      OR: [{ startedAt: null }, { startedAt: { lt: cutoff } }],
      players: { none: { joinedAt: { gte: cutoff } } },
      votes: { none: { createdAt: { gte: cutoff } } },
    },
  });
}

// ============================================================================
// Create and join
// ============================================================================

export async function createSessionWithHost(
  data: Prisma.PickSessionCreateInput,
  host: { status: "picking" | "done"; progress: number }
) {
  const { secret, secretHash } = newSecret();
  const session = await prisma.pickSession.create({
    data: {
      ...data,
      players: { create: { name: data.hostName, isHost: true, secretHash, ...host } },
    },
    include: { players: true },
  });
  return { session, playerId: session.players[0].id, secret };
}

/** Join by name. A taken name can only be rejoined with that player's secret. */
export async function joinSession(code: string, name: string, secrets: string[]) {
  return prisma.$transaction(async (tx) => {
    const session = await findSession(tx, code);
    if (session.status !== "active") {
      throw new PickError("Session is no longer active", 400);
    }

    const existing = session.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      const secret = secrets.find((s) => hashSecret(s) === existing.secretHash);
      if (!secret) {
        throw new PickError(
          `"${existing.name}" is already taken in this session. Pick another name (you can only rejoin as ${existing.name} from the browser you joined with).`,
          409
        );
      }
      return { session, player: toPlayerInfo(existing), secret, isRejoining: true };
    }

    if (secrets.length >= MAX_PLAYERS_PER_BROWSER) {
      throw new PickError(
        `This device has already joined this session with ${MAX_PLAYERS_PER_BROWSER} names. Rejoin with one of them or use another device.`,
        409
      );
    }

    if (session.players.length >= MAX_PLAYERS_PER_SESSION) {
      throw new PickError("This session is full", 409);
    }

    const { secret, secretHash } = newSecret();
    const player = await tx.pickSessionPlayer.create({
      data: { sessionId: session.id, name, secretHash },
    });
    return { session, player: toPlayerInfo(player), secret, isRejoining: false };
  });
}

// ============================================================================
// State transitions (each one is a single transaction)
// ============================================================================

export async function startSession(code: string, secrets: string[], playerId?: string) {
  await prisma.$transaction(async (tx) => {
    const { session, player } = await authenticate(tx, code, secrets, playerId);
    if (!player.isHost) throw new PickError("Only the host can start the session", 403);
    if (session.status !== "active") throw new PickError("Session is no longer active", 409);
    await tx.pickSession.updateMany({
      where: { id: session.id, status: "active", startedAt: null },
      data: { startedAt: new Date() },
    });
  });
}

function assertPicking(session: { status: string; startedAt: Date | null }) {
  if (session.status !== "active") throw new PickError("Session is no longer active", 409);
  if (!session.startedAt) throw new PickError("Picking has not started yet", 409);
}

async function endIfAllDone(tx: Db, sessionId: string) {
  const picking = await tx.pickSessionPlayer.count({
    where: { sessionId, status: { not: "done" } },
  });
  if (picking === 0) await finishSession(tx, sessionId);
}

export async function castVote(
  code: string,
  secrets: string[],
  vote: { playerId?: string; gameId: string; decision: Decision }
) {
  const { gameId, decision } = vote;
  await prisma.$transaction(async (tx) => {
    const { session, player } = await authenticate(tx, code, secrets, vote.playerId);
    assertPicking(session);
    if (player.status === "done") throw new PickError("You have already finished picking", 409);
    const gameIds: string[] = JSON.parse(session.gameIdsJson);
    if (!gameIds.includes(gameId)) throw new PickError("Game is not part of this session", 400);

    await tx.pickSessionVote.upsert({
      where: {
        sessionId_playerId_gameId: { sessionId: session.id, playerId: player.id, gameId },
      },
      create: { sessionId: session.id, playerId: player.id, gameId, decision },
      update: { decision },
    });

    const progress = await tx.pickSessionVote.count({ where: { playerId: player.id } });
    // Games deleted since the session was created can't be voted on
    const total = await tx.game.count({ where: { id: { in: gameIds } } });
    const done = progress >= total;
    await tx.pickSessionPlayer.update({
      where: { id: player.id },
      data: { progress, ...(done && { status: "done" }) },
    });
    if (done) await endIfAllDone(tx, session.id);
  });
}

export async function completePlayer(code: string, secrets: string[], playerId?: string) {
  await prisma.$transaction(async (tx) => {
    const { session, player } = await authenticate(tx, code, secrets, playerId);
    if (session.status === "completed") return;
    assertPicking(session);
    await tx.pickSessionPlayer.update({ where: { id: player.id }, data: { status: "done" } });
    await endIfAllDone(tx, session.id);
  });
}

/** Host ends the session. Repeated calls return the stored results. */
export async function endSession(code: string, secrets: string[], playerId?: string) {
  return prisma.$transaction(async (tx) => {
    const { session, player } = await authenticate(tx, code, secrets, playerId);
    if (!player.isHost) throw new PickError("Only the host can end the session", 403);
    if (session.status === "active") assertPicking(session);
    return finishSession(tx, session.id);
  });
}

/**
 * Give the host role to the longest-joined connected player if the host is not
 * connected. Returns true if the host changed.
 */
export async function transferHost(
  code: string,
  isConnected: (playerId: string) => boolean
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const session = await findSession(tx, code);
    if (session.status !== "active") return false;
    const host = session.players.find((p) => p.isHost);
    if (host && isConnected(host.id)) return false;
    const next = session.players.find((p) => !p.isHost && isConnected(p.id));
    if (!next) return false;

    await tx.pickSessionPlayer.updateMany({
      where: { sessionId: session.id, isHost: true },
      data: { isHost: false },
    });
    await tx.pickSessionPlayer.update({ where: { id: next.id }, data: { isHost: true } });
    return true;
  });
}

// ============================================================================
// Results
// ============================================================================

/** Vote data only; game metadata is joined at display time. */
export interface GameVoteResult {
  id: string;
  likes: number;
  picks: number;
  skips: number;
  likedBy: string[];
  pickedBy: string[];
  isUnanimous: boolean;
}

export interface FinalResults {
  unanimousMatches: GameVoteResult[];
  rankedResults: GameVoteResult[];
}

export function countVoters(votes: { playerId: string }[]): number {
  return new Set(votes.map((v) => v.playerId)).size;
}

/** Unanimity is among the players who voted on something. */
export function computeResults(
  gameIds: string[],
  players: { id: string; name: string }[],
  votes: { playerId: string; gameId: string; decision: string }[]
): FinalResults {
  const names = new Map(players.map((p) => [p.id, p.name]));
  const voters = countVoters(votes);
  const results = gameIds.map((id) => {
    const by = (decision: Decision) =>
      votes
        .filter((v) => v.gameId === id && v.decision === decision)
        .map((v) => names.get(v.playerId) ?? "Unknown");
    const likedBy = by("like");
    const pickedBy = by("pick");
    return {
      id,
      likes: likedBy.length,
      picks: pickedBy.length,
      skips: by("skip").length,
      likedBy,
      pickedBy,
      isUnanimous: voters > 0 && likedBy.length + pickedBy.length === voters,
    };
  });

  // Shuffle to break ties randomly (done once, then persisted), then stable sort
  for (let i = results.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [results[i], results[j]] = [results[j], results[i]];
  }
  results.sort((a, b) =>
    a.isUnanimous !== b.isUnanimous ? (a.isUnanimous ? -1 : 1) : b.likes - a.likes
  );

  return {
    unanimousMatches: results.filter((r) => r.isUnanimous),
    rankedResults: results.filter((r) => !r.isUnanimous && (r.likes > 0 || r.picks > 0)),
  };
}

/** Complete an active session exactly once; later callers get the same results. */
async function finishSession(tx: Db, sessionId: string): Promise<FinalResults> {
  const claim = await tx.pickSession.updateMany({
    where: { id: sessionId, status: "active" },
    data: { status: "completed", completedAt: new Date() },
  });
  const session = await tx.pickSession.findUniqueOrThrow({
    where: { id: sessionId },
    include: { players: true, votes: true },
  });
  if (claim.count === 0) {
    if (!session.finalResultsJson) throw new PickError("Session is no longer active", 409);
    return JSON.parse(session.finalResultsJson);
  }

  const results = computeResults(JSON.parse(session.gameIdsJson), session.players, session.votes);
  await tx.pickSession.update({
    where: { id: sessionId },
    data: {
      finalResultsJson: JSON.stringify(results),
      winnerGameId:
        results.unanimousMatches[0]?.id ?? results.rankedResults[0]?.id ?? null,
    },
  });
  return results;
}
