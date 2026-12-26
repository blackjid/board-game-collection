// Request/response plumbing shared by the pick session routes
import { NextRequest, NextResponse } from "next/server";
import { PickError, parseSecrets, pickCookieName, cookieValue } from "@/lib/pick-sessions";

const COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export function readSecrets(request: NextRequest, code: string): string[] {
  return parseSecrets(request.cookies.get(pickCookieName(code))?.value);
}

export function setSecretCookie(
  request: NextRequest,
  response: NextResponse,
  code: string,
  secret: string
) {
  const protocol = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol;
  response.cookies.set(pickCookieName(code), cookieValue(secret, readSecrets(request, code)), {
    httpOnly: true,
    sameSite: "lax",
    // Not tied to NODE_ENV: guests also play over plain http on a LAN
    secure: protocol.startsWith("https"),
    path: "/", // needed by both /api/pick and /api/socketio
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

export function pickErrorResponse(error: unknown, fallback: string) {
  if (error instanceof PickError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(`${fallback}:`, error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

export async function readPlayerId(request: NextRequest): Promise<string | undefined> {
  const body = await request.json().catch(() => null);
  return typeof body?.playerId === "string" ? body.playerId : undefined;
}
