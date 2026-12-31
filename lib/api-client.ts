// Client-safe fetch wrapper for our own API routes. No server imports here.

export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status; 0 when the server could not be reached */
    readonly status: number,
    /** The `code` of the error body, e.g. a BggErrorCode */
    readonly code?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiInit extends Omit<RequestInit, "body" | "headers"> {
  /** Sent as JSON */
  body?: unknown;
  /** Sent as it is, instead of a body */
  file?: File;
  headers?: Record<string, string>;
}

const isAbort = (error: unknown) => (error as Error | null)?.name === "AbortError";

function toRequestInit({ body, file, headers, ...init }: ApiInit): RequestInit {
  if (file) return { ...init, headers: { "Content-Type": "application/pdf", ...headers }, body: file };
  if (body === undefined) return { ...init, ...(headers && { headers }) };
  return {
    ...init,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  };
}

/** Fetch an API route. Throws ApiError on any non-2xx answer. */
export async function apiFetch<T = unknown>(url: string, init?: ApiInit): Promise<T> {
  let response: Response;
  try {
    response = await (init ? fetch(url, toRequestInit(init)) : fetch(url));
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new ApiError("Could not reach the server. Check your connection.", 0);
  }

  // Empty and non-JSON bodies (a proxy error page) read as null
  let data: unknown = null;
  try {
    data = await response.json();
  } catch (error) {
    if (isAbort(error)) throw error;
  }

  if (!response.ok) {
    const body = data as { error?: unknown; code?: unknown } | null;
    throw new ApiError(
      typeof body?.error === "string" ? body.error : `Request failed (HTTP ${response.status})`,
      response.status,
      typeof body?.code === "string" ? body.code : undefined
    );
  }
  return data as T;
}

export const isSessionExpired = (error: unknown) =>
  error instanceof ApiError && error.status === 401;

/** Login page that returns to the current one. Call in the browser only. */
export const loginHref = () =>
  `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;

/** What to tell the user. Strings are our own validation messages. */
export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (typeof error === "string") return error;
  if (isSessionExpired(error)) return "Your session has expired. Sign in again to continue.";
  return error instanceof ApiError ? error.message : fallback;
}

const BGG_MESSAGES: Record<string, string> = {
  BGG_QUEUED: "BoardGameGeek is still preparing the collection. Try again in a minute.",
  BGG_AUTH: "BoardGameGeek rejected this server's access token. Check the BGG_TOKEN setting.",
  BGG_RATE_LIMITED: "BoardGameGeek is limiting requests. Wait a few minutes, then try again.",
  BGG_INVALID_USER: "BoardGameGeek does not know that username. Check it in Settings.",
  BGG_UPSTREAM: "BoardGameGeek is having trouble right now. Try again later.",
};

/** Swap a typed BGG error for plain words; anything else passes through */
export function explainBggError(error: unknown): unknown {
  const code = error instanceof ApiError ? error.code : undefined;
  return (code && BGG_MESSAGES[code]) || error;
}

/**
 * Run a bulk operation one item at a time (SQLite takes one writer) and
 * return what failed, so it can stay selected for a retry.
 */
export async function settleEach<T>(items: T[], run: (item: T) => Promise<unknown>) {
  const failed: T[] = [];
  let error: unknown;
  for (const item of items) {
    try {
      await run(item);
    } catch (e) {
      failed.push(item);
      error = e;
    }
  }
  return { failed, error };
}
