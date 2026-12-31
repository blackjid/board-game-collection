import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, sessionCookieOptions } from "@/lib/session-cookie";

// Pages that require admin access (will redirect to login)
const ADMIN_PAGES = ["/settings"];

// API routes where mutating methods (POST, PATCH, DELETE) require admin
// GET requests are public for collection viewing - public check done in API route
const PROTECTED_API_PREFIXES = [
  "/api/games",
  "/api/collection",
  "/api/collections",
  "/api/settings",
  "/api/chats",
];

// Dynamic pages (app/**/page.tsx) whose responses may carry the session cookie.
// An allowlist on purpose: static pages such as /login are cacheable by shared
// caches, so they must never get a Set-Cookie.
const RENEWABLE_PAGES =
  /^\/(|plays|profile|stats|stats\/review|players\/[^/]+|settings(\/.*)?|pick|pick\/join|pick\/lists\/[^/]+|pick\/session\/[^/]+|game\/[^/]+|lists\/[^/]+|ask(\/[^/]+)?|ask\/(rulebooks|game)\/[^/]+)$/;

/** A real page load: not an API call, RSC fetch or prefetch */
function isPageNavigation(request: NextRequest): boolean {
  const { headers } = request;
  const purpose = `${headers.get("purpose")} ${headers.get("sec-purpose")}`;
  if (
    request.method !== "GET" ||
    headers.has("rsc") ||
    headers.has("next-router-prefetch") ||
    purpose.includes("prefetch")
  ) {
    return false;
  }

  // Browsers omit Sec-Fetch-* on plain-http origins other than localhost. There,
  // only document loads ask for text/html (fetch() sends */*, RSC text/x-component).
  const mode = headers.get("sec-fetch-mode");
  return mode ? mode === "navigate" : !!headers.get("accept")?.includes("text/html");
}

/**
 * Continue the request, sliding the session cookie's expiry on page loads.
 * Pages cannot set cookies while rendering, so it happens here.
 */
function next(request: NextRequest) {
  const response = NextResponse.next();
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (
    sessionId &&
    RENEWABLE_PAGES.test(request.nextUrl.pathname) &&
    isPageNavigation(request)
  ) {
    response.cookies.set(SESSION_COOKIE_NAME, sessionId, sessionCookieOptions());
  }

  return response;
}

// NOTE: this is not authentication. It only checks that a cookie exists; every
// route handler and page must validate the session itself.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const method = request.method;

  // Check if this is an admin page
  const isAdminPage = ADMIN_PAGES.some((route) => pathname.startsWith(route));

  // Check if this is a protected API with a mutating method
  const isProtectedApi =
    PROTECTED_API_PREFIXES.some((prefix) => pathname.startsWith(prefix)) &&
    ["POST", "PATCH", "DELETE"].includes(method);

  // Check if viewing a specific collection (GET /api/collections/[id])
  // Allow all GET requests to /api/collections/[id] - public check done in API route
  const collectionMatch = pathname.match(/^\/api\/collections\/([^/]+)$/);
  const isViewingCollection = collectionMatch && method === "GET";

  // Allow GET requests to collection API - public check is done in the API route itself
  if (isViewingCollection) {
    return next(request);
  }

  // If not a protected route, allow through
  if (!isAdminPage && !isProtectedApi) {
    return next(request);
  }

  // Get session cookie
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (!sessionId) {
    if (isAdminPage) {
      // Redirect to login page for admin pages
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname + request.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }
    // Return 401 for protected API routes
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Cookie exists - route handlers will validate session and admin role
  return next(request);
}

export const config = {
  matcher: [
    // Everything that may carry a session, to renew the cookie
    // (not api/rulebooks: Next passes on only 10 MB of a body that went through here)
    "/((?!_next/|api/auth/|api/socketio|api/rulebooks|.*\\..*).*)",
    "/settings/:path*",
    "/api/games/:path*",
    "/api/collection/:path*",
    "/api/collections/:path*",
    "/api/settings/:path*",
  ],
};
