"use client";

import { useMemo, useSyncExternalStore } from "react";
import { ApiError, apiFetch, isSessionExpired } from "@/lib/api-client";
import type { PlayFormValues } from "@/components/PlayFormDialog";
import type { ExpansionOption } from "@/components/ExpansionSelector";

// Plays logged without a connection. They wait on this device, under the user
// who logged them, and are sent when the server answers again.

export interface WaitingPlay {
  /** Goes with every attempt: the server saves a play once however often it is sent */
  clientId: string;
  userId: string;
  gameId: string;
  gameName: string;
  values: PlayFormValues;
  sessionCode?: string;
  /** What the form offered, to edit it without a connection */
  expansions: ExpansionOption[];
  /** Changed since it was first tried: an earlier try may have arrived */
  edited?: boolean;
  /** Why the server refused it: not sent again until edited or asked to */
  refused?: string;
}

const KEY = "waiting-plays";
/** A connection this slow counts as none */
const TIMEOUT_MS = 15_000;

// ============================================================================
// On the device
// ============================================================================

const listeners = new Set<() => void>();
const stored = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // Storage is blocked
  }
};

function parse(raw: string | null): WaitingPlay[] {
  try {
    const plays: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(plays) ? plays : [];
  } catch {
    return [];
  }
}

function write(change: (plays: WaitingPlay[]) => WaitingPlay[]) {
  const plays = change(parse(stored()));
  try {
    if (plays.length) localStorage.setItem(KEY, JSON.stringify(plays));
    else localStorage.removeItem(KEY);
  } catch {
    throw new ApiError("Could not reach the server, nor keep the play on this device.", 0);
  }
  listeners.forEach((listener) => listener());
}

const find = (clientId: string) => parse(stored()).find((play) => play.clientId === clientId);

const update = (clientId: string, changes: Partial<WaitingPlay>) =>
  write((plays) => plays.map((play) => (play.clientId === clientId ? { ...play, ...changes } : play)));

export const dropWaitingPlay = (clientId: string) =>
  write((plays) => plays.filter((play) => play.clientId !== clientId));

export function editWaitingPlay(clientId: string, values: PlayFormValues) {
  if (!find(clientId)) {
    throw new ApiError("This play is no longer waiting. Look for it in your plays.", 409);
  }
  update(clientId, { values, edited: true, refused: undefined });
}

function subscribe(listener: () => void) {
  // Another tab changed it
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The plays this user logged here that the server does not have yet */
export function useWaitingPlays(userId: string | null): WaitingPlay[] {
  const raw = useSyncExternalStore(subscribe, stored, () => null);
  return useMemo(() => parse(raw).filter((play) => play.userId === userId), [raw, userId]);
}

// ============================================================================
// Sending
// ============================================================================

/** Not crypto.randomUUID: a plain http address does not have it */
const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, "0")).join("");

/** No answer from the app itself: the server is away, or a proxy says it is */
const isUnreachable = (error: unknown) =>
  error instanceof ApiError && [0, 502, 503, 504].includes(error.status);

const playBody = (values: PlayFormValues) => ({
  playedAt: values.playedAt,
  location: values.location || null,
  savedLocationId: values.savedLocationId,
  duration: values.duration,
  notes: values.notes || null,
  outcome: values.outcome,
  players: values.players,
  expansionIds: values.expansionIds,
});

async function send({ clientId, userId, gameId, sessionCode, values, edited }: WaitingPlay) {
  const { play, repeated } = await apiFetch<{ play: { id: string }; repeated?: boolean }>("/api/plays", {
    method: "POST",
    body: { ...playBody(values), gameId, sessionCode, clientId, loggedBy: userId },
    signal: AbortSignal.timeout?.(TIMEOUT_MS),
  });
  // An earlier try did arrive, with what the play said then
  if (repeated && edited) {
    await apiFetch(`/api/plays/${play.id}`, { method: "PATCH", body: playBody(values) });
  }
}

/** Log a play. "waiting": there is no connection, so it was kept on the device */
export async function logPlay(play: Omit<WaitingPlay, "clientId">): Promise<"logged" | "waiting"> {
  const waiting = { ...play, clientId: newId() };
  try {
    await send(waiting);
    return "logged";
  } catch (error) {
    if (!play.userId || !isUnreachable(error)) throw error;
    write((plays) => [...plays, waiting]);
    return "waiting";
  }
}

/** Being edited: not to be sent meanwhile */
let held: string | null = null;
export const holdWaitingPlay = (clientId: string | null) => {
  held = clientId;
};

/** One tab at a time */
const alone = async <T,>(run: () => Promise<T>, busy: T): Promise<T> =>
  navigator.locks
    ? navigator.locks.request(KEY, { ifAvailable: true }, (lock) => (lock ? run() : busy))
    : run();

/**
 * Send what waits, oldest first. Refused plays only with `again`. `refused`
 * counts those the server refused now, `error` is why it stopped early: no connection, or nobody signed in.
 */
export function sendWaitingPlays(
  userId: string,
  { again = false } = {}
): Promise<{ sent: number; refused: number; error?: unknown }> {
  return alone(
    async () => {
      let sent = 0;
      let refused = 0;
      const mine = parse(stored()).filter((play) => play.userId === userId && (again || !play.refused));
      for (const { clientId } of mine) {
        // As it is now: it may have been edited or dropped while others were sent
        let play = find(clientId);
        while (play && clientId !== held) {
          try {
            await send(play);
            const now = find(clientId);
            if (!now) break;
            // Edited while it was on its way: send that too
            if (JSON.stringify(now.values) !== JSON.stringify(play.values)) {
              play = now;
              continue;
            }
            dropWaitingPlay(clientId);
            sent += 1;
          } catch (error) {
            if (isUnreachable(error) || isSessionExpired(error)) return { sent, refused, error };
            // The server's own trouble passes; what it refuses, it will refuse again
            if (error instanceof ApiError && error.status < 500 && error.status !== 429) {
              update(clientId, { refused: error.message });
              refused += 1;
            }
          }
          break;
        }
      }
      return { sent, refused };
    },
    { sent: 0, refused: 0 }
  );
}
