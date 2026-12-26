import { NextRequest, NextResponse } from "next/server";
import { checkPassword } from "@/lib/password-check";
import {
  DEVICE_COOKIE_NAME,
  createDeviceToken,
  deviceCookieOptions,
} from "@/lib/login-device";
import { findUserByEmail } from "@/lib/users";
import { createSession, getSessionCookieOptions } from "@/lib/auth";
import { apiRoute, readJson } from "@/lib/api-route";

function invalidCredentials() {
  return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
}

export const POST = apiRoute(
  "An error occurred during login",
  async (request: NextRequest) => {
    const body = await readJson(request, { maxBytes: 4096 });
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

    const matched = await checkPassword(request, email, user, password);
    if (matched instanceof NextResponse) return matched;
    if (!matched || !user) return invalidCredentials();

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
  }
);
