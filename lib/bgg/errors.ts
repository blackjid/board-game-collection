// ============================================================================
// BGG API errors
// ============================================================================

export type BggErrorCode =
  | "BGG_QUEUED"
  | "BGG_AUTH"
  | "BGG_RATE_LIMITED"
  | "BGG_INVALID_USER"
  | "BGG_UPSTREAM";

// Status our API routes answer with. BGG_AUTH is deliberately not 401/403:
// it means the server's BGG token is bad, not that the caller is logged out.
const HTTP_STATUS: Record<BggErrorCode, number> = {
  BGG_QUEUED: 503,
  BGG_AUTH: 502,
  BGG_RATE_LIMITED: 429,
  BGG_INVALID_USER: 400,
  BGG_UPSTREAM: 502,
};

export class BggError extends Error {
  // The client is shared across bundles, each with its own copy of this class
  static [Symbol.hasInstance](value: unknown): boolean {
    return value instanceof Error && value.name === "BggError";
  }

  constructor(
    readonly code: BggErrorCode,
    message: string,
    /** How long BGG asked us to wait, when it said */
    readonly retryAfterMs?: number,
    /** BGG answered, but not with anything we could use: the request may be at fault */
    readonly badAnswer = false
  ) {
    super(message);
    this.name = "BggError";
  }
}

export function bggErrorStatus(code: BggErrorCode): number {
  return HTTP_STATUS[code];
}
