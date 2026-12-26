import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  DEVICE_COOKIE_NAME,
  createDeviceToken,
  deviceCookieOptions,
} from "@/lib/login-device";
import { passwordError } from "@/lib/password-policy";
import { normalizeEmail } from "@/lib/users";
import { isValidSetupToken, setupTokenRequired } from "@/lib/setup-token";
import {
  hashPassword,
  createSession,
  isFirstUser,
  getSessionCookieOptions,
} from "@/lib/auth";

function registrationClosed() {
  return NextResponse.json(
    { error: "Registration is disabled. Please contact an administrator." },
    { status: 403 }
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password, name, setupToken } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const invalidPassword = passwordError(password);
    if (invalidPassword) {
      return NextResponse.json({ error: invalidPassword }, { status: 400 });
    }

    // Check if this is the first user
    const firstUser = await isFirstUser();

    // If not the first user, registration is disabled (admin creates users)
    if (!firstUser) return registrationClosed();

    if (setupTokenRequired() && !isValidSetupToken(setupToken)) {
      return NextResponse.json(
        { error: "Invalid setup token. It is in the server log, or set SETUP_TOKEN." },
        { status: 403 }
      );
    }

    // Hash password and create user
    const passwordHash = await hashPassword(password);
    // Count again with the create: two requests may both have passed the check above
    const user = await prisma.$transaction(async (tx) => {
      if ((await tx.user.count()) > 0) return null;
      return tx.user.create({
        data: {
          email: normalizeEmail(email),
          passwordHash,
          name: name || null,
          role: "admin", // First user is always admin
        },
      });
    });
    if (!user) return registrationClosed();

    // Create session and set cookie on response
    const sessionId = await createSession(user.id, passwordHash);
    if (!sessionId) return registrationClosed();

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
      createDeviceToken(passwordHash),
      deviceCookieOptions()
    );

    return response;
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "An error occurred during registration" },
      { status: 500 }
    );
  }
}
