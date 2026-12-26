import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "@/lib/client-ip";
import { startLoginAttempt } from "@/lib/rate-limit";
import { withPasswordSlot } from "@/lib/password-gate";
import {
  DEVICE_COOKIE_NAME,
  createDeviceToken,
  deviceCookieOptions,
  readDeviceToken,
} from "@/lib/login-device";
import { findUserByEmail, normalizeEmail } from "@/lib/users";
import {
  burnPasswordCheck,
  verifyPassword,
  createSession,
  getSessionCookieOptions,
} from "@/lib/auth";

function invalidCredentials() {
  return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
}

function retryLater(status: number, error: string, seconds: number) {
  return NextResponse.json(
    { error },
    { status, headers: { "Retry-After": String(seconds) } }
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    // 254 is the longest real address; also bounds the limiter's keys
    if (typeof email !== "string" || typeof password !== "string" || email.length > 254) {
      return invalidCredentials();
    }

    const user = await findUserByEmail(email);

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

    // Verify password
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
    if (!(await check) || !user) {
      return invalidCredentials();
    }
    attempt.refund();

    // Create session and set cookie on response
    const sessionId = await createSession(user.id, user.passwordHash);
    // Reset while we were checking: the password no longer works
    if (!sessionId) return invalidCredentials();

    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });

    response.cookies.set("session_id", sessionId, await getSessionCookieOptions());
    response.cookies.set(
      DEVICE_COOKIE_NAME,
      createDeviceToken(user.passwordHash),
      deviceCookieOptions()
    );

    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "An error occurred during login" },
      { status: 500 }
    );
  }
}
