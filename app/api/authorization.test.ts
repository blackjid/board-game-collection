// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { readdirSync, readFileSync } from "fs";
import path from "path";

/**
 * Cross-route authorization matrix, run against the real lib/auth.
 * proxy.ts only checks that a session cookie exists, so every handler listed
 * here must reject a bogus cookie itself.
 */

const { cookie, calls, sessionFindUnique } = vi.hoisted(() => ({
  cookie: { value: undefined as string | undefined },
  calls: [] as string[],
  sessionFindUnique: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie.value ? { value: cookie.value } : undefined),
    set: vi.fn(),
    delete: vi.fn(),
  }),
}));

// Any prisma call other than the session lookup is recorded: a rejected request
// must not touch the database.
vi.mock("@/lib/prisma", () => ({
  default: new Proxy(
    {},
    {
      get: (_, model: string) =>
        model === "session"
          ? { findUnique: sessionFindUnique }
          : new Proxy(
              {},
              {
                get: (_, method: string) => async () => {
                  calls.push(`${model}.${method}`);
                  return null;
                },
              }
            ),
    }
  ),
}));

import * as collections from "./collections/route";
import * as collection from "./collections/[id]/route";
import * as collectionGames from "./collections/[id]/games/route";
import * as duplicate from "./collections/[id]/duplicate/route";
import * as share from "./collections/[id]/share/route";
import * as games from "./games/route";
import * as game from "./games/[id]/route";
import * as preferences from "./games/[id]/preferences/route";
import * as scrape from "./games/[id]/scrape/route";
import * as ownership from "./games/[id]/ownership/route";
import * as rescrape from "./games/rescrape-expansions/route";
import * as scrapeActive from "./games/scrape-active/route";
import * as settings from "./settings/route";
import * as collectionImport from "./collection/import/route";
import * as scrapeStatus from "./scrape-status/route";
import * as players from "./players/route";
import * as player from "./players/[id]/route";
import * as playerMerge from "./players/[id]/merge/route";
import * as locations from "./locations/route";
import * as location from "./locations/[id]/route";
import * as plays from "./plays/route";
import * as play from "./plays/[id]/route";
import * as playDefaults from "./plays/defaults/route";
import * as users from "./auth/users/route";
import * as user from "./auth/users/[id]/route";
import * as sessionsAdmin from "./pick/sessions/admin/route";
import * as sessions from "./pick/sessions/route";
import * as bggSearch from "./bgg/search/route";
import * as exportPlays from "./export/plays/route";
import * as exportCollection from "./export/collection/route";
import * as backup from "./export/backup/route";

type Handler = (request: NextRequest, context: never) => Promise<Response>;
type Entry = [route: string, method: string, module: object];

const adminOnly: Entry[] = [
  ["collections", "POST", collections],
  ["collections/[id]", "PATCH", collection],
  ["collections/[id]", "DELETE", collection],
  ["collections/[id]/games", "POST", collectionGames],
  ["collections/[id]/games", "PATCH", collectionGames],
  ["collections/[id]/games", "DELETE", collectionGames],
  ["collections/[id]/duplicate", "POST", duplicate],
  ["collections/[id]/share", "POST", share],
  ["collections/[id]/share", "DELETE", share],
  ["games/[id]", "PATCH", game],
  ["games/[id]/preferences", "PATCH", preferences],
  ["games/[id]/preferences", "GET", preferences],
  ["games/[id]/scrape", "POST", scrape],
  ["games/[id]/ownership", "PATCH", ownership],
  ["games/rescrape-expansions", "POST", rescrape],
  ["games/rescrape-expansions", "GET", rescrape],
  ["settings", "GET", settings],
  ["collection/import", "GET", collectionImport],
  ["games/scrape-active", "POST", scrapeActive],
  ["settings", "PATCH", settings],
  ["collection/import", "POST", collectionImport],
  ["scrape-status", "GET", scrapeStatus],
  ["scrape-status", "POST", scrapeStatus],
  ["scrape-status", "DELETE", scrapeStatus],
  ["players/[id]", "PATCH", player],
  ["players/[id]", "DELETE", player],
  ["players/[id]/merge", "POST", playerMerge],
  ["auth/users", "GET", users],
  ["auth/users", "POST", users],
  ["auth/users/[id]", "PATCH", user],
  ["auth/users/[id]", "DELETE", user],
  ["pick/sessions/admin", "GET", sessionsAdmin],
  ["pick/sessions/admin", "DELETE", sessionsAdmin],
  ["pick/sessions", "GET", sessions],
  ["locations/[id]", "PATCH", location],
  ["locations/[id]", "DELETE", location],
  ["export/backup", "POST", backup],
];

const loggedIn: Entry[] = [
  ["export/plays", "GET", exportPlays],
  ["export/collection", "GET", exportCollection],
  ["games", "POST", games],
  ["bgg/search", "GET", bggSearch],
  ["locations", "GET", locations],
  ["locations/[id]", "GET", location],
  ["players", "GET", players],
  ["players/[id]", "GET", player],
  ["plays", "GET", plays],
  ["plays/[id]", "GET", play],
  ["plays/defaults", "GET", playDefaults],
  ["players", "POST", players],
  ["locations", "POST", locations],
  ["plays", "POST", plays],
  ["plays/[id]", "PATCH", play],
  ["plays/[id]", "DELETE", play],
];

// Public on purpose. GET handlers marked "filtered" apply lib/visibility
// (covered in app/visibility.db.test.tsx). The pick-session flow is for guests.
const publicHandlers = [
  "health GET",
  "ready GET",
  "auth/me GET",
  "collections GET", // filtered
  "collections/[id] GET", // filtered
  "games GET", // filtered
  "games/[id] GET", // filtered
  "lists/[slug]/pick GET", // filtered
  "pick GET", // filtered
  "pick/sessions/[code] GET",
  "pick/sessions/[code]/results GET",
  "auth/login POST",
  "auth/logout POST",
  "auth/register POST",
  "pick/sessions POST",
  "pick/sessions/[code]/complete POST",
  "pick/sessions/[code]/end POST",
  "pick/sessions/[code]/join POST",
  "pick/sessions/[code]/start POST",
  "pick/sessions/[code]/tiebreak POST", // needs the player's secret
  "pick/sessions/[code]/vote POST",
];

function call([route, method, module]: Entry) {
  const handler = (module as Record<string, Handler>)[method];
  const request = new NextRequest(`http://localhost/api/${route}`, {
    method,
    ...(method !== "GET" && { body: "{}" }),
  });
  return handler(request, { params: Promise.resolve({ id: "x" }) } as never);
}

function sessionFor(role: string) {
  return {
    id: "s",
    expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    user: { id: "u", role },
  };
}

function routeHandlers(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return routeHandlers(
        path.join(dir, entry.name),
        prefix ? `${prefix}/${entry.name}` : entry.name
      );
    }
    if (entry.name !== "route.ts") return [];
    const source = readFileSync(path.join(dir, entry.name), "utf8");
    return [
      ...source.matchAll(/export (?:async )?(?:function|const) (GET|HEAD|POST|PUT|PATCH|DELETE)\b/g),
    ].map((match) => `${prefix} ${match[1]}`);
  });
}

describe("API authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.length = 0;
    cookie.value = "s";
  });

  it("classifies every handler", () => {
    const known = [
      ...[...adminOnly, ...loggedIn].map(([route, method]) => `${route} ${method}`),
      ...publicHandlers,
    ];
    const unknown = routeHandlers(path.resolve(__dirname)).filter(
      (handler) => !known.includes(handler)
    );
    expect(unknown).toEqual([]);
  });

  describe.each([...adminOnly, ...loggedIn])("%s %s", (...entry) => {
    it("returns 401 for a bogus session cookie", async () => {
      sessionFindUnique.mockResolvedValue(null);

      const response = await call(entry);

      expect(response.status).toBe(401);
      expect(calls).toEqual([]);
    });

    it("returns 401 without a cookie", async () => {
      cookie.value = undefined;

      const response = await call(entry);

      expect(response.status).toBe(401);
      expect(calls).toEqual([]);
    });
  });

  describe.each(adminOnly)("%s %s", (...entry) => {
    it("returns 403 for a non-admin user", async () => {
      sessionFindUnique.mockResolvedValue(sessionFor("user"));

      const response = await call(entry);

      expect(response.status).toBe(403);
      expect(calls).toEqual([]);
    });
  });

  describe.each(loggedIn)("%s %s", (...entry) => {
    it("lets a non-admin user past the guard", async () => {
      sessionFindUnique.mockResolvedValue(sessionFor("user"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      const response = await call(entry);

      expect([401, 403]).not.toContain(response.status);
    });
  });
});
