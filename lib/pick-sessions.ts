// Collaborative pick sessions: player identity, state transitions and results.
//
// A player proves who they are with a random secret kept in an httpOnly cookie
// (one per session code); only its hash is stored. The player id is public and
// only selects which of the browser's secrets to act as.
import { createHash, randomBytes } from "node:crypto";
import type { Server } from "socket.io";
import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { parseJsonArray } from "@/lib/json-array";
import { HttpError } from "./http-error";
import { MUST_PLAY_LIMIT, deckRank, type Filters, type PickGame } from "./picker";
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
    totalGames: parseJsonArray(session.gameIdsJson).length,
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

export async function playerVotes(playerId: string) {
  const votes = await prisma.pickSessionVote.findMany({
    where: { playerId },
    select: { gameId: true, decision: true },
  });
  return {
    votedGameIds: votes.map((v) => v.gameId),
    mustPlayIds: votes.filter((v) => v.decision === "pick").map((v) => v.gameId),
  };
}

/**
 * The same games for everyone, shuffled per player. The order comes from a hash,
 * so it survives a reload without being stored.
 */
export function orderForPlayer<G extends PickGame>(
  games: G[],
  playerId: string,
  filters: Partial<Filters>
): G[] {
  return games
    .map((game) => ({
      game,
      rank: deckRank(game, filters),
      key: createHash("sha256").update(`${playerId}:${game.id}`).digest("hex"),
    }))
    .sort((a, b) => a.rank - b.rank || a.key.localeCompare(b.key))
    .map(({ game }) => game);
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
    const gameIds = parseJsonArray(session.gameIdsJson);
    if (!gameIds.includes(gameId)) throw new PickError("Game is not part of this session", 400);
    if (decision === "pick") {
      const used = await tx.pickSessionVote.count({
        where: { playerId: player.id, decision: "pick", gameId: { not: gameId } },
      });
      if (used >= MUST_PLAY_LIMIT) {
        throw new PickError(`You have used both of your "Must play" votes`, 409);
      }
    }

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
    // An open tie-break still needs someone who can end it
    if (session.status !== "active" && !hasOpenTie(session)) return false;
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

/** A second, single vote among the games tied for first */
export interface TieBreak {
  gameIds: string[];
  /** Game by player id */
  votes: Record<string, string>;
  /** Null while the vote is open */
  winnerId: string | null;
}

export interface FinalResults {
  unanimousMatches: GameVoteResult[];
  rankedResults: GameVoteResult[];
  tieBreak?: TieBreak;
}

/** Old sessions can have filter keys and values that new sessions no longer accept. */
export function readSessionFilters(json: string): Partial<Filters> {
  try {
    const value = JSON.parse(json);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/** Never redraw a stored winner or overwrite a tie-break if the saved results are damaged. */
export function readFinalResults(json: string | null): FinalResults {
  const invalid = new PickError("Saved results are unavailable", 409);
  if (!json) throw invalid;
  let results: FinalResults;
  try {
    results = JSON.parse(json);
  } catch {
    throw invalid;
  }
  const isText = (value: unknown) => typeof value === "string";
  const isTextList = (value: unknown) => Array.isArray(value) && value.every(isText);
  const validList = (list: GameVoteResult[]) =>
    Array.isArray(list) && list.every((game) => game && isText(game.id) &&
      [game.likes, game.picks, game.skips].every(Number.isInteger) &&
      isTextList(game.likedBy) && isTextList(game.pickedBy) &&
      typeof game.isUnanimous === "boolean");
  if (!validList(results?.unanimousMatches) || !validList(results?.rankedResults)) throw invalid;
  const tie = results.tieBreak;
  if (tie !== undefined) {
    const inTie = (id: unknown) => isText(id) && tie.gameIds.includes(id as string);
    // A missing winner is damage, not an open vote: only null means open
    if (!tie || !isTextList(tie.gameIds) || !tie.gameIds.length ||
      !tie.votes || typeof tie.votes !== "object" || Array.isArray(tie.votes) ||
      !Object.values(tie.votes).every(inTie) ||
      !(tie.winnerId === null || inTie(tie.winnerId))) throw invalid;
  }
  return results;
}

/** A "Must play" counts as this many likes */
const MUST_PLAY_WEIGHT = 2;
const score = (r: GameVoteResult) => r.likes + MUST_PLAY_WEIGHT * r.picks;

/** The games sharing first place; empty if one game leads alone */
export function tiedForFirst({ unanimousMatches, rankedResults }: FinalResults): string[] {
  const list = unanimousMatches.length > 0 ? unanimousMatches : rankedResults;
  const tied = list.filter((r) => score(r) === score(list[0])).map((r) => r.id);
  return tied.length > 1 ? tied : [];
}

/** How long after the end of a session a tie can be voted on */
export const TIE_WINDOW_MS = 60 * 60 * 1000;

const inTieWindow = (completedAt: Date | null) =>
  !!completedAt && Date.now() - completedAt.getTime() < TIE_WINDOW_MS;

/** A tie-break that has been started and can still be voted in */
function hasOpenTie(session: {
  type: string;
  completedAt: Date | null;
  finalResultsJson: string | null;
}): boolean {
  if (session.type !== "collaborative" || !session.finalResultsJson) return false;
  if (!inTieWindow(session.completedAt)) return false;
  const { tieBreak }: FinalResults = readFinalResults(session.finalResultsJson);
  return !!tieBreak && !tieBreak.winnerId;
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
    a.isUnanimous !== b.isUnanimous ? (a.isUnanimous ? -1 : 1) : score(b) - score(a)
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
    return readFinalResults(session.finalResultsJson);
  }

  const gameIds = parseJsonArray(session.gameIdsJson);
  if (!gameIds.length) throw new PickError("Cannot finish a session with no games", 409);
  const results = computeResults(gameIds, session.players, session.votes);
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

// ============================================================================
// Tie-break
// ============================================================================

export const TIE_ACTIONS = ["start", "vote", "end"] as const;
export type TieAction = (typeof TIE_ACTIONS)[number];

/** Close the vote; games still level keep the order drawn when the session ended */
function decideTie(results: FinalResults, tie: TieBreak): string {
  const votes = Object.values(tie.votes);
  const count = (id: string) => votes.filter((v) => v === id).length;
  const winnerId = tie.gameIds.reduce((best, id) => (count(id) > count(best) ? id : best));
  tie.winnerId = winnerId;
  for (const list of [results.unanimousMatches, results.rankedResults]) {
    const index = list.findIndex((r) => r.id === winnerId);
    if (index > 0) list.unshift(...list.splice(index, 1));
  }
  return winnerId;
}

/** The players who swiped: they are the ones who vote in a tie-break */
export function voterIds(votes: { playerId: string }[]): string[] {
  return [...new Set(votes.map((v) => v.playerId))];
}

/** Close a tie-break whose time is up, counting the votes it got */
export async function closeExpiredTie(sessionId: string): Promise<FinalResults> {
  return prisma.$transaction(async (tx) => {
    const session = await tx.pickSession.findUniqueOrThrow({ where: { id: sessionId } });
    const results: FinalResults = readFinalResults(session.finalResultsJson);
    const tie = results.tieBreak;
    if (!tie || tie.winnerId || inTieWindow(session.completedAt)) return results;
    const winnerGameId = decideTie(results, tie);
    await tx.pickSession.update({
      where: { id: sessionId },
      data: { finalResultsJson: JSON.stringify(results), winnerGameId },
    });
    return results;
  });
}

/**
 * Start (host), vote in (once each, for those who swiped) or end (host) the
 * tie-break of a finished group session, within TIE_WINDOW_MS of its end. It
 * closes by itself once everyone who swiped has voted. Transactions run one at
 * a time, so no vote is lost or counted twice.
 */
export async function tieBreak(
  code: string,
  secrets: string[],
  input: { playerId?: string; action: TieAction; gameId?: string }
) {
  await prisma.$transaction(async (tx) => {
    const { session, player } = await authenticate(tx, code, secrets, input.playerId);
    if (input.action !== "vote" && !player.isHost) {
      throw new PickError(`Only the host can ${input.action} the tie-break`, 403);
    }
    if (session.type !== "collaborative" || !session.finalResultsJson) {
      throw new PickError("This session has no results to vote on", 409);
    }
    if (!inTieWindow(session.completedAt)) {
      throw new PickError("The time to break this tie is over", 409);
    }
    const results: FinalResults = readFinalResults(session.finalResultsJson);
    let tie = results.tieBreak;
    let winnerId: string | undefined;

    if (input.action === "start") {
      if (tie) return;
      const gameIds = tiedForFirst(results);
      if (gameIds.length === 0) throw new PickError("There is no tie to break", 409);
      tie = results.tieBreak = { gameIds, votes: {}, winnerId: null };
    } else if (input.action === "end") {
      if (!tie) throw new PickError("The tie-break has not started", 409);
      if (tie.winnerId) return;
      winnerId = decideTie(results, tie);
    } else {
      if (!tie || tie.winnerId) throw new PickError("The tie-break is not open", 409);
      if (!input.gameId || !tie.gameIds.includes(input.gameId)) {
        throw new PickError("Game is not part of the tie-break", 400);
      }
      const swiped = voterIds(
        await tx.pickSessionVote.findMany({
          where: { sessionId: session.id },
          select: { playerId: true },
        })
      );
      if (!swiped.includes(player.id)) {
        throw new PickError("Only players who swiped vote in the tie-break", 403);
      }
      if (Object.hasOwn(tie.votes, player.id)) throw new PickError("You have already voted", 409);
      tie.votes[player.id] = input.gameId;
      if (swiped.every((id) => Object.hasOwn(tie!.votes, id))) {
        winnerId = decideTie(results, tie);
      }
    }

    await tx.pickSession.update({
      where: { id: session.id },
      data: {
        finalResultsJson: JSON.stringify(results),
        ...(winnerId && { winnerGameId: winnerId }),
      },
    });
  });
}

/** What players may see of the tie-break: who has voted, and totals once closed */
export interface TieBreakInfo {
  status: "available" | "open" | "done";
  gameIds: string[];
  /** Who may vote: those who swiped */
  voterIds: string[];
  votedPlayerIds: string[];
  winnerId: string | null;
  counts: Record<string, number> | null;
}

export function tieBreakInfo(
  session: { type: string; completedAt: Date | null; votes: { playerId: string }[] },
  results: FinalResults
): TieBreakInfo | null {
  const tie = results.tieBreak;
  const voters = voterIds(session.votes);
  if (!tie) {
    if (session.type !== "collaborative" || !inTieWindow(session.completedAt)) return null;
    const gameIds = tiedForFirst(results);
    if (gameIds.length === 0) return null;
    return {
      status: "available",
      gameIds,
      voterIds: voters,
      votedPlayerIds: [],
      winnerId: null,
      counts: null,
    };
  }
  const votes = Object.values(tie.votes);
  return {
    status: tie.winnerId ? "done" : "open",
    gameIds: tie.gameIds,
    voterIds: voters,
    votedPlayerIds: Object.keys(tie.votes),
    winnerId: tie.winnerId,
    counts: tie.winnerId
      ? Object.fromEntries(tie.gameIds.map((id) => [id, votes.filter((v) => v === id).length]))
      : null,
  };
}

/** Tell the session's room to read the results again. Never fails the caller. */
export function broadcastResults(code: string) {
  const { io } = globalThis as unknown as { io?: Server<never, ServerToClientEvents> };
  io?.to(code.toUpperCase()).emit("results-update");
}
