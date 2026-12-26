import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "./client-ip";
import { startLoginAttempt } from "./rate-limit";
import { withPasswordSlot } from "./password-gate";
import { DEVICE_COOKIE_NAME, readDeviceToken } from "./login-device";
import { normalizeEmail } from "./users";
import { burnPasswordCheck, verifyPassword } from "./auth";

function retryLater(status: number, error: string, seconds: number) {
  return NextResponse.json(
    { error },
    { status, headers: { "Retry-After": String(seconds) } }
  );
}

/**
 * The one way to check a password someone typed: rate limited and gated.
 * Answers whether it matched, or the 429/503 to send back without checking.
 */
export async function checkPassword(
  request: NextRequest,
  email: string,
  user: { passwordHash: string } | null,
  password: string
): Promise<boolean | NextResponse> {
  const device = user
    ? readDeviceToken(request.cookies.get(DEVICE_COOKIE_NAME)?.value, user.passwordHash)
    : null;

  // Unknown emails are limited and timed exactly like known ones
  const attempt = startLoginAttempt({
    account: normalizeEmail(email),
    ip: getClientIp(request.headers),
    device,
  });
  if (!attempt.allowed) {
    const seconds = attempt.retryAfterSeconds;
    const wait =
      seconds < 120 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
    return retryLater(429, `Too many login attempts. Try again in ${wait}.`, seconds);
  }

  const check = withPasswordSlot(device !== null, async () => {
    if (user) return verifyPassword(password, user.passwordHash);
    await burnPasswordCheck(password);
    return false;
  });
  if (!check) {
    // Nothing was checked, so it does not count
    attempt.refund();
    return retryLater(503, "The server is busy. Try again in a few seconds.", 2);
  }
  if (!(await check) || !user) return false;
  attempt.refund();
  return true;
}
