// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { readdirSync } from "fs";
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
        new Proxy(
          {},
          {
            get: (_, method: string) => {
              if (model === "session" && method === "findUnique") {
                return sessionFindUnique;
              }
              return async () => {
                calls.push(`${model}.${method}`);
                return /^(update|delete)Many$/.test(method) ? { count: 0 } : null;
              };
            },
          }
        ),
    }
  ),
}));

type Handler = (request: NextRequest, context: never) => Promise<Response>;
type Entry = [route: string, method: string];

const adminOnly: Entry[] = [
  ["games/rescrape-expansions", "POST"],
  ["games/rescrape-expansions", "GET"],
  ["settings", "GET"],
  ["collection/import", "GET"],
  ["games/scrape-active", "POST"],
  ["settings", "PATCH"],
  ["settings/ask", "GET"],
  ["settings/ask", "PATCH"],
  ["collection/import", "POST"],
  ["plays/import", "POST"],
  ["plays/import/preview", "POST"],
  ["scrape-status", "DELETE"],
  ["players/[id]", "PATCH"],
  ["players/[id]", "DELETE"],
  ["players/[id]/merge", "POST"],
  ["players/guests", "GET"],
  ["players/guests", "POST"],
  ["auth/users", "GET"],
  ["auth/users", "POST"],
  ["auth/users/[id]", "PATCH"],
  ["auth/users/[id]", "DELETE"],
  ["pick/sessions/admin", "GET"],
  ["pick/sessions/admin", "DELETE"],
  ["pick/sessions", "GET"],
  ["locations/[id]", "PATCH"],
  ["locations/[id]", "DELETE"],
  ["export/backup", "POST"],
];

// Admins and collection managers
const managerOnly: Entry[] = [
  ["collections", "POST"],
  ["collections/[id]", "PATCH"],
  ["collections/[id]", "DELETE"],
  ["collections/[id]/games", "POST"],
  ["collections/[id]/games", "PATCH"],
  ["collections/[id]/games", "DELETE"],
  ["collections/[id]/games/bulk", "POST"],
  ["collections/preview", "POST"],
  ["collections/[id]/duplicate", "POST"],
  ["collections/[id]/share", "POST"],
  ["collections/[id]/share", "DELETE"],
  ["games/[id]", "PATCH"],
  ["games/[id]/preferences", "PATCH"],
  ["games/[id]/preferences", "GET"],
  ["games/[id]/scrape", "POST"],
  ["games/[id]/ownership", "GET"],
  ["games/[id]/ownership", "PATCH"],
  ["games/[id]/loan", "POST"],
  ["games/[id]/loan", "PATCH"],
  ["games/[id]/house-rules", "PATCH"],
  ["rulebooks", "POST"],
  ["rulebooks/[id]", "DELETE"],
  ["games/[id]", "DELETE"],
  ["games/[id]/deletion", "GET"],
  ["scrape-status", "GET"],
  ["scrape-status", "POST"],
];

const loggedIn: Entry[] = [
  ["auth/profile", "PATCH"],
  ["auth/profile/password", "POST"],
  ["auth/profile/sessions", "DELETE"],
  ["export/plays", "GET"],
  ["export/collection", "GET"],
  ["games", "POST"],
  ["bgg/search", "GET"],
  ["locations", "GET"],
  ["offline", "GET"],
  ["locations/[id]", "GET"],
  ["players", "GET"],
  ["players/[id]", "GET"],
  ["chats", "GET"],
  ["chats", "POST"],
  ["chats/[id]", "GET"],
  ["chats/[id]", "PATCH"],
  ["chats/[id]", "DELETE"],
  ["chats/[id]/stop", "POST"],
  ["chats/[id]/stream", "GET"],
  ["rulebooks/[id]/file", "GET"],
  ["plays", "GET"],
  ["plays/[id]", "GET"],
  ["plays/defaults", "GET"],
  ["players", "POST"],
  ["locations", "POST"],
  ["plays", "POST"],
  ["plays/[id]", "PATCH"],
  ["plays/[id]", "DELETE"],
];

// Every handler of every app/api/**/route.ts belongs to one of these lists:
// a new one fails "classifies every handler" until it is added.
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
  "search GET", // filtered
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

const loadRoute = (route: string): Promise<Record<string, Handler>> =>
  import(/* @vite-ignore */ path.join(__dirname, route, "route.ts"));

async function call([route, method]: Entry) {
  const handler = (await loadRoute(route))[method];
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

/** "route METHOD" for every handler the route modules actually export */
async function exportedHandlers(): Promise<string[]> {
  const routes = readdirSync(__dirname, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "route.ts")
    .map((file) => path.dirname(file).split(path.sep).join("/"));

  const handlers = await Promise.all(
    routes.map(async (route) =>
      Object.keys(await loadRoute(route))
        .filter((name) => /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(name))
        .map((method) => `${route} ${method}`)
    )
  );
  return handlers.flat();
}

describe("API authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.length = 0;
    cookie.value = "s";
  });

  it("classifies every handler, and lists none that is gone", async () => {
    const classified = [
      ...[...adminOnly, ...managerOnly, ...loggedIn].map(([route, method]) => `${route} ${method}`),
      ...publicHandlers,
    ];

    // A handler missing here is new: decide who may call it, then list it
    expect((await exportedHandlers()).sort()).toEqual(classified.sort());
  }, 30_000);

  describe.each([...adminOnly, ...managerOnly, ...loggedIn])("%s %s", (...entry) => {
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

  describe.each([
    ...adminOnly.flatMap((entry) => [[...entry, "user"], [...entry, "manager"]] as const),
    ...managerOnly.map((entry) => [...entry, "user"] as const),
  ])("%s %s", (route, method, role) => {
    const entry: Entry = [route, method];
    it(`returns 403 for a ${role}`, async () => {
      sessionFindUnique.mockResolvedValue(sessionFor(role));

      const response = await call(entry);

      expect(response.status).toBe(403);
      expect(calls).toEqual([]);
    });
  });

  describe.each(managerOnly)("%s %s", (...entry) => {
    it("lets a collection manager past the guard", async () => {
      sessionFindUnique.mockResolvedValue(sessionFor("manager"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      const response = await call(entry);

      expect([401, 403]).not.toContain(response.status);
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
