// Fetch and browser stubs shared by the failure-path tests
import { vi } from "vitest";

export function response(body: unknown, status = 200): Response {
  return { ok: status < 300, status, json: async () => body } as Response;
}

export const failure = (error = "Boom", status = 500) => response({ error }, status);

/** Stub fetch: `routes` maps "METHOD /url" (prefix match) to a response */
export function stubFetch(routes: Record<string, Response> = {}) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    const key = Object.keys(routes).find((k) => call === k || call.startsWith(`${k}?`));
    return key ? routes[key] : response({});
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** What jsdom lacks and Base UI or the sidebar need */
export function stubBrowser() {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}
