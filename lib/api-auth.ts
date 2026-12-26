import { NextResponse } from "next/server";
import { requireAdmin, requireAuth } from "@/lib/auth";

/**
 * Route handler guards. proxy.ts only checks that a session cookie exists, so
 * every protected handler must call one of these (or requireAuth/requireAdmin).
 */

function authErrorResponse(error: unknown): NextResponse {
  if (error instanceof Error && error.message === "Unauthorized") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (error instanceof Error && error.message === "Forbidden") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  throw error;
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
