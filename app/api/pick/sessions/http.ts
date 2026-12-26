// Request/response plumbing shared by the pick session routes
import { NextRequest, NextResponse } from "next/server";
import { parseSecrets, pickCookieName, cookieValue } from "@/lib/pick-sessions";
import { readJson } from "@/lib/api-route";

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

/** Bodies of the player routes are a name or an id and a decision */
export const PLAYER_BODY = { maxBytes: 4096 };

export async function readPlayerId(request: NextRequest): Promise<string | undefined> {
  const body = await readJson(request, { ...PLAYER_BODY, optional: true });
  return typeof body.playerId === "string" ? body.playerId : undefined;
}
