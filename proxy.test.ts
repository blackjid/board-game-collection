// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { readdirSync } from "fs";
import path from "path";
import { proxy, config } from "./proxy";

// A full page load in a browser on https or localhost
const NAVIGATION: Record<string, string> = {
  "sec-fetch-mode": "navigate",
  accept: "text/html,application/xhtml+xml,*/*;q=0.8",
};

function request(
  url: string,
  { method = "GET", session = "abc" as string | null, headers = NAVIGATION } = {}
) {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: { ...headers, ...(session && { cookie: `session_id=${session}` }) },
  });
}

const setCookie = async (...args: Parameters<typeof request>) =>
  (await proxy(request(...args))).headers.get("set-cookie");

/** The URL path of every page.tsx under app/ */
function pagePaths(dir: string, segments: string[] = []): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      const segment = entry.name.startsWith("(")
        ? []
        : [entry.name.replace(/^\[.*\]$/, "x1")];
      return pagePaths(path.join(dir, entry.name), [...segments, ...segment]);
    }
    return entry.name === "page.tsx" ? [`/${segments.join("/")}`] : [];
  });
}

describe("proxy session cookie renewal", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  // /login is the only static page
  const dynamicPages = pagePaths(path.resolve(__dirname, "app")).filter((p) => p !== "/login");

  it("finds the pages", () => {
    expect(dynamicPages.length).toBeGreaterThanOrEqual(9);
  });

  it.each(dynamicPages)("re-sets the same cookie on a navigation to %s", async (url) => {
    const response = await proxy(request(url));

    expect(response.cookies.get("session_id")).toMatchObject({
      value: "abc",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
  });

  it.each(["/login", "/login?redirect=/settings", "/nope", "/_not-found", "/pick/nope"])(
    "never sets a cookie on the static route %s",
    async (url) => {
      expect(await setCookie(url)).toBeNull();
      expect(await setCookie(url, { headers: { accept: "text/html" } })).toBeNull();
    }
  );

  it.each(["/api/plays", "/api/collections/1", "/api/auth/me", "/api/auth/logout"])(
    "never sets a cookie on the API route %s",
    async (url) => {
      expect(await setCookie(url)).toBeNull();
      expect(await setCookie(url, { method: "POST" })).toBeNull();
    }
  );

  it.each([
    ["a fetch", { "sec-fetch-mode": "cors", accept: "*/*" }],
    ["an RSC fetch", { ...NAVIGATION, rsc: "1" }],
    ["a router prefetch", { ...NAVIGATION, "next-router-prefetch": "1" }],
    ["a browser prefetch", { ...NAVIGATION, "sec-purpose": "prefetch;prerender" }],
    ["a legacy prefetch", { ...NAVIGATION, purpose: "prefetch" }],
    ["plain-http fetch", { accept: "*/*" }],
    ["plain-http RSC", { accept: "text/x-component" }],
  ] as [string, Record<string, string>][])("ignores %s", async (_, headers) => {
    expect(await setCookie("/plays", { headers })).toBeNull();
  });

  it("falls back to Accept where Sec-Fetch headers are absent (plain http)", async () => {
    expect(await setCookie("/plays", { headers: { accept: "text/html" } })).toContain(
      "session_id=abc"
    );
  });

  it("respects SESSION_EXPIRY_DAYS", async () => {
    vi.stubEnv("SESSION_EXPIRY_DAYS", "7");
    vi.resetModules();
    const fresh = await import("./proxy");

    const response = await fresh.proxy(request("/"));

    expect(response.cookies.get("session_id")?.maxAge).toBe(7 * 24 * 60 * 60);
  });

  it("never creates a cookie", async () => {
    expect(await setCookie("/", { session: null })).toBeNull();
  });

  it.each([
    ["/", true],
    ["/game/1", true],
    ["/lists/party", true],
    ["/api/auth/login", false],
    ["/_next/static/chunk.js", false],
    ["/favicon.ico", false],
  ])("matcher for %s: %s", (url, expected) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(expected);
  });
});

describe("proxy gatekeeping", () => {
  it("rejects protected mutations without a cookie", async () => {
    const response = await proxy(
      request("/api/collections", { method: "POST", session: null })
    );

    expect(response.status).toBe(401);
  });

  it("redirects admin pages without a cookie to login", async () => {
    const response = await proxy(request("/settings?tab=users", { session: null }));

    expect(response.headers.get("location")).toMatch(
      /\/login\?redirect=%2Fsettings%3Ftab%3Dusers$/
    );
  });

  it("does not redirect /login, so a dead cookie cannot loop", async () => {
    const response = await proxy(request("/login?redirect=/settings", { session: "dead" }));

    expect(response.headers.get("location")).toBeNull();
  });
});
