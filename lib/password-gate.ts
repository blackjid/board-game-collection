/**
 * Caps password checks in flight. Each costs ~250ms of CPU on a libuv thread
 * (there are 4), so unbounded anonymous logins would starve everything else.
 * Browsers that logged in before have a slot and a queue of their own.
 */

export const MAX_RUNNING = 3;
export const RESERVED_FOR_KNOWN = 1;
export const MAX_QUEUED = 8;

// Anonymous checks stop short of MAX_RUNNING, leaving room for known devices
const ANONYMOUS_LIMIT = MAX_RUNNING - RESERVED_FOR_KNOWN;

function createState() {
  return { running: 0, known: [] as (() => void)[], anonymous: [] as (() => void)[] };
}

const globalForGate = globalThis as unknown as {
  passwordGate?: ReturnType<typeof createState>;
};
const state = (globalForGate.passwordGate ??= createState());

function release() {
  state.running--;
  const next =
    state.known.shift() ??
    (state.running < ANONYMOUS_LIMIT ? state.anonymous.shift() : undefined);
  if (next) {
    state.running++;
    next();
  }
}

/** Runs the check when there is room, or returns null when the queue is full */
export function withPasswordSlot<T>(known: boolean, check: () => Promise<T>): Promise<T> | null {
  const queue = known ? state.known : state.anonymous;
  const limit = known ? MAX_RUNNING : ANONYMOUS_LIMIT;

  let turn: Promise<void>;
  if (queue.length === 0 && state.running < limit) {
    state.running++;
    turn = Promise.resolve();
  } else if (queue.length < MAX_QUEUED) {
    turn = new Promise((resolve) => queue.push(resolve));
  } else {
    return null;
  }

  return turn.then(check).finally(release);
}
