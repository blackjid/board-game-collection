import { NextResponse } from "next/server";
import { requireAdmin, requireAuth, requireCollectionManager } from "@/lib/auth";
import { AuthError } from "@/lib/http-error";

/**
 * Route handler guards. proxy.ts only checks that a session cookie exists, so
 * every protected handler must call one of these (or requireAuth/requireAdmin).
 */

function authErrorResponse(error: unknown): NextResponse {
  if (!(error instanceof AuthError)) throw error;
  return NextResponse.json({ error: error.message }, { status: error.status });
}

/** Returns a 401/403 response to send back, or null if the caller is logged in. */
export async function denyUnlessUser(): Promise<NextResponse | null> {
  try {
    await requireAuth();
    return null;
  } catch (error) {
    return authErrorResponse(error);
  }
}

/** Returns a 401/403 response to send back, or null if the caller is an admin. */
export async function denyUnlessAdmin(): Promise<NextResponse | null> {
  try {
    await requireAdmin();
    return null;
  } catch (error) {
    return authErrorResponse(error);
  }
}

/** Returns a 401/403 response to send back, or null if the caller may edit the collection. */
export async function denyUnlessCollectionManager(): Promise<NextResponse | null> {
  try {
    await requireCollectionManager();
    return null;
  } catch (error) {
    return authErrorResponse(error);
  }
}
