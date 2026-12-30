"use client";

import { useSyncExternalStore } from "react";
import { ApiError, apiFetch } from "@/lib/api-client";
import type { OfflinePages } from "@/lib/offline-pages";

// The whole collection on this device, for those who ask for it. The service
// worker (public/sw.js) holds the copy and says what is missing or old; the
// page asks for one thing at a time, so it can show how far it is.

/** Users who want it on this device. Their copy itself goes when they sign out */
const KEY = "offline-copy";
/** Older pages are fetched again when the app opens */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const AT_ONCE = 3;

export interface OfflineCopy {
  games: number;
  /** Bytes */
  size: number;
  /** When everything was last saved, or null while the first copy is not complete */
  savedAt: number | null;
  /** Things the server failed to give */
  missing: number;
}

interface State {
  copy: OfflineCopy | null;
  progress: { done: number; total: number } | null;
  error: unknown;
}

const IDLE: State = { copy: null, progress: null, error: null };
let state = IDLE;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  changed();
};

function users(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

const isOn = (userId: string) => users().includes(userId);

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useOfflineCopy(userId: string) {
  const on = useSyncExternalStore(subscribe, () => isOn(userId), () => false);
  return { on, ...useSyncExternalStore(subscribe, () => state, () => IDLE) };
}

/** Ask the service worker, which may not be there */
async function ask<T>(type: string, data: object = {}, timeout = 60_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ApiError("Saving for offline use is not available right now.", 0)), timeout);
  });
  const answer = async () => {
    if (!("serviceWorker" in navigator)) throw new ApiError("This browser cannot save the app for offline use.", 0);
    const { active } = await navigator.serviceWorker.ready;
    const { port1, port2 } = new MessageChannel();
    const reply = new Promise<T>((resolve) => {
      port1.onmessage = ({ data }) => resolve(data);
    });
    active?.postMessage({ type, ...data }, [port2]);
    return reply;
  };
  try {
    const result = await Promise.race([answer(), late]);
    if ((result as { error?: string } | null)?.error === "full") {
      throw new ApiError("This device is out of space. Free some up, then try again.", 0);
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

async function save(userId: string, force: boolean) {
  const old = await ask<OfflineCopy | null>("copy", {}, 10_000);
  set({ copy: old });
  if (!force && old?.savedAt && !old.missing && old.savedAt > Date.now() - MAX_AGE_MS) return;

  const list = await apiFetch<OfflinePages>("/api/offline");
  // Switched off meanwhile
  if (!isOn(userId)) return;
  const { todo } = await ask<{ todo: string[] }>("keep", {
    ...list,
    viewer: userId,
    since: force ? Date.now() : Date.now() - MAX_AGE_MS,
  });
  if (!isOn(userId)) {
    await ask("forget", {}, 10_000);
    return;
  }
  let done = 0;
  let stopped = false;
  const queue = [...todo];
  set({ progress: { done, total: todo.length } });

  const work = async () => {
    for (let key = queue.shift(); key && !stopped; key = queue.shift()) {
      const { error } = await ask<{ error?: "network" | "gone" }>("keep-one", { key });
      // Switched off, or signed out
      if (error === "gone") stopped = true;
      if (error === "network") {
        throw new ApiError("The connection was lost. The rest is saved when it is back.", 0);
      }
      done += 1;
      set({ progress: { done, total: todo.length } });
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  } catch (error) {
    stopped = true;
    throw error;
  }
  if (!stopped) set({ copy: await ask<OfflineCopy | null>("kept") });
}

let running: Promise<void> | null = null;

/**
 * Bring this device's copy up to date, if this user wants one. What is already
 * saved and recent is left as it is, unless `force`.
 */
export function updateOfflineCopy(userId: string, { force = false } = {}): Promise<void> {
  if (!isOn(userId)) return Promise.resolve();
  running ??= (async () => {
    set({ error: null });
    const run = () => save(userId, force);
    try {
      // One tab at a time
      await (navigator.locks
        ? navigator.locks.request(KEY, { ifAvailable: true }, (lock) => (lock ? run() : undefined))
        : run());
    } catch (error) {
      if (isOn(userId)) set({ error });
    } finally {
      running = null;
      set({ progress: null });
    }
  })();
  return running;
}

export async function setOfflineCopy(userId: string, on: boolean) {
  const others = users().filter((id) => id !== userId);
  localStorage.setItem(KEY, JSON.stringify(on ? [...others, userId] : others));
  changed();
  if (!on) {
    set({ copy: null, error: null });
    if ("serviceWorker" in navigator) await ask("forget", {}, 10_000);
    return;
  }
  // Or the browser may drop it when space runs out
  void navigator.storage?.persist?.().catch(() => {});
  // A run that is being switched off ends first
  await running;
  await updateOfflineCopy(userId);
}
