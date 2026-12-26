// Errors that carry the status an API route answers with. No framework imports:
// lib modules bundled into server.ts use these too.

export class HttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Not logged in (401) or logged in without the role (403) */
export class AuthError extends HttpError {
  constructor(message: "Unauthorized" | "Forbidden") {
    super(message, message === "Forbidden" ? 403 : 401);
    this.name = "AuthError";
  }
}

/** Prisma's error code, e.g. P2025, if this is one */
export function prismaCode(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}

/** The record to update or delete does not exist */
export function isRecordNotFound(error: unknown): boolean {
  return prismaCode(error) === "P2025";
}
