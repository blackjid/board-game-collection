import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentSessionId, hashPassword, requireAuth } from "@/lib/auth";
import {
  DEVICE_COOKIE_NAME,
  createDeviceToken,
  deviceCookieOptions,
} from "@/lib/login-device";
import { checkPassword } from "@/lib/password-check";
import { passwordError } from "@/lib/password-policy";
import { exceptSession } from "@/lib/users";
import { apiRoute, check, readJson } from "@/lib/api-route";

// POST - Change your own password; signs out your other sessions
export const POST = apiRoute(
  "Could not change your password",
  async (request: NextRequest) => {
    const user = await requireAuth();
    const { currentPassword, newPassword } = await readJson(request, { maxBytes: 4096 });

    check(typeof currentPassword === "string" && currentPassword, "Current password is required");
    const invalidPassword = passwordError(newPassword);
    check(!invalidPassword, invalidPassword ?? "");

    const matched = await checkPassword(request, user.email, user, currentPassword);
    if (matched instanceof NextResponse) return matched;
    // Not 401: that would read as an expired session
    check(matched, "Current password is incorrect");

    const passwordHash = await hashPassword(newPassword as string);
    const sessionId = await getCurrentSessionId();
    await prisma.user.update({
      // The old hash: a reset that landed meanwhile wins
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { passwordHash, sessions: { deleteMany: exceptSession(sessionId) } },
    });

    const response = NextResponse.json({ success: true });
    // The old device cookie died with the old password
    response.cookies.set(
      DEVICE_COOKIE_NAME,
      createDeviceToken(passwordHash),
      deviceCookieOptions()
    );
    return response;
  },
  "Your password was changed elsewhere while saving. Sign in again."
);
