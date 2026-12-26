import { createHash, randomBytes } from "node:crypto";
import { compare, hash } from "@node-rs/bcrypt";
import { cookies } from "next/headers";
import prisma from "./prisma";
import { AuthError } from "./http-error";
import {
  SESSION_COOKIE_NAME,
  SESSION_EXPIRY_DAYS,
  sessionCookieOptions,
} from "./session-cookie";

export async function getSessionCookieOptions() {
  return sessionCookieOptions();
}

// Password utilities
export async function hashPassword(password: string): Promise<string> {
  return hash(password, { cost: 12 });
}

export async function verifyPassword(
  password: string,
  hashedPassword: string
): Promise<boolean> {
  return compare(password, hashedPassword);
}

// Same cost as real hashes, matching nothing: unknown emails take as long as wrong passwords
const DUMMY_HASH = "$2b$12$/9yFT14UdXcWH8xGbfeYTuhm.AEUJoE4pf5gl3Cf1CZtFDOKCxX4.";

export async function burnPasswordCheck(password: string): Promise<void> {
  await compare(password, DUMMY_HASH);
}

// Session utilities

/** The cookie holds the token, the database only its hash (Session.id) */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const PASSWORD_CHANGED = Symbol("password changed");

/**
 * Returns the token to put in the cookie, or null if the password is no longer
 * the one that was verified (reset while the login was in flight).
 */
export async function createSession(
  userId: string,
  passwordHash: string
): Promise<string | null> {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + SESSION_EXPIRY_DAYS);
  const token = randomBytes(32).toString("base64url");

  // Logins are rare: a cheap place to drop expired rows
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });

  try {
    await prisma.$transaction(async (tx) => {
      // Write first: it takes SQLite's write lock, so no reset can slip in
      // between the re-read and the commit
      await tx.session.create({
        data: { id: hashSessionToken(token), userId, expiresAt },
      });
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { passwordHash: true },
      });
      if (user?.passwordHash !== passwordHash) throw PASSWORD_CHANGED;
    });
  } catch (error) {
    if (error === PASSWORD_CHANGED) return null;
    throw error;
  }

  return token;
}

export async function deleteSession(token: string): Promise<void> {
  await prisma.session.delete({
    where: { id: hashSessionToken(token) },
  }).catch(() => {
    // Session might already be deleted
  });
}

/** Database id of the caller's session, if they sent one */
export async function getCurrentSessionId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  return token ? hashSessionToken(token) : null;
}

export async function getSessionFromCookie() {
  const sessionId = await getCurrentSessionId();

  if (!sessionId) {
    return null;
  }

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    include: { user: true },
  });

  if (!session) {
    return null;
  }

  // Check if session is expired
  if (new Date() > session.expiresAt) {
    await prisma.session.deleteMany({ where: { id: sessionId } });
    return null;
  }

  // Sliding expiration: only extend when less than half the window remains.
  // Only the DB row: this runs while rendering, where cookies are read-only.
  // proxy.ts keeps the cookie alive.
  const halfWindowMs = (SESSION_EXPIRY_DAYS / 2) * 24 * 60 * 60 * 1000;
  const timeRemainingMs = session.expiresAt.getTime() - Date.now();

  if (timeRemainingMs < halfWindowMs) {
    const newExpiresAt = new Date();
    newExpiresAt.setDate(newExpiresAt.getDate() + SESSION_EXPIRY_DAYS);

    await prisma.session.update({
      where: { id: sessionId },
      data: { expiresAt: newExpiresAt },
    });
  }

  return session;
}

export async function getCurrentUser() {
  const session = await getSessionFromCookie();
  return session?.user || null;
}

export async function requireAuth() {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Unauthorized");
  }
  return user;
}

export async function requireAdmin() {
  const user = await requireAuth();
  if (user.role !== "admin") {
    throw new AuthError("Forbidden");
  }
  return user;
}

// Cookie utilities
export async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, await getSessionCookieOptions());
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

// Check if this is the first user (to make them admin)
export async function isFirstUser(): Promise<boolean> {
  const count = await prisma.user.count();
  return count === 0;
}
