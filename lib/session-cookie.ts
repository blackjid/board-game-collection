// Dependency-free so proxy.ts can use it without pulling in Prisma

export const SESSION_COOKIE_NAME = "session_id";

const DEFAULT_EXPIRY_DAYS = 30;
const configuredDays = Number(process.env.SESSION_EXPIRY_DAYS);

// Browsers cap cookie lifetimes at 400 days
export const SESSION_EXPIRY_DAYS =
  Number.isInteger(configuredDays) && configuredDays >= 1 && configuredDays <= 400
    ? configuredDays
    : DEFAULT_EXPIRY_DAYS;

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_EXPIRY_DAYS * 24 * 60 * 60,
  };
}
