import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "http://app.test";
const PAGE = "/game/1";
const COVER = "/_next/image?url=%2Fa.jpg&w=640&q=75";

/** public/sw.js with caches in memory */
function startWorker() {
  // Bytes, as a real cache keeps them. Not a Response to clone: in Node, once a
  // clone is garbage collected the original can no longer be read
  const stores = new Map<string, Map<string, { body: ArrayBuffer; init: ResponseInit }>>();
  const failPut = vi.fn<(key: string) => void>();
  const keyOf = (request: string | Request) =>
    typeof request === "string" ? request : request.url.replace(ORIGIN, "");
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        match: async (request: string | Request) => {
          const kept = store.get(keyOf(request));
          return kept && new Response(kept.body, kept.init);
        },
        put: async (request: string | Request, value: Response) => {
          failPut(keyOf(request));
          const init = { status: value.status, headers: [...value.headers] };
          store.set(keyOf(request), { body: await value.arrayBuffer(), init });
        },
        delete: async (request: string | Request) => store.delete(keyOf(request)),
        keys: async () => [...store.keys()].map((key) => new Request(ORIGIN + key)),
      };
    },
    delete: async (name: string) => stores.delete(name),
  };
  const listeners: Record<string, (event: unknown) => void> = {};
  const fetchMock = vi.fn(async (key: string) => new Response(`body of ${key}`));
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      location: new URL(ORIGIN),
      addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener),
    },
    caches, fetch: fetchMock, Response, Request, URL, URLSearchParams, setTimeout, clearTimeout,
  });
  const ask = (type: string, data: object = {}) =>
    new Promise<unknown>((resolve, reject) =>
      listeners.message({
        data: { type, ...data },
        ports: [{ postMessage: resolve }],
        waitUntil: (work: Promise<unknown>) => work.catch(reject),
      })
    );
  const saved = () => [...stores.values()].flatMap((store) => [...store.keys()]);
  return { ask, saved, fetchMock, failPut };
}

describe("the collection kept by the service worker", () => {
  let worker: ReturnType<typeof startWorker>;
  beforeEach(async () => {
    worker = startWorker();
    await worker.ask("keep", { viewer: "u1", games: 1, pages: [PAGE], images: [COVER], since: 0 });
  });

  it("saves what it is asked for, and removes it when switched off", async () => {
    expect(await worker.ask("keep-one", { key: PAGE })).toEqual({});
    expect(await worker.ask("keep-one", { key: COVER })).toEqual({});
    expect(worker.saved()).toEqual(expect.arrayContaining([PAGE, COVER]));
    expect(await worker.ask("kept")).toMatchObject({ games: 1, missing: 0 });

    await worker.ask("forget");
    expect(worker.saved()).toEqual(["/__viewer"]);
  });

  it.each([PAGE, COVER])("leaves nothing of %s when switched off while it is fetched", async (key) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    worker.fetchMock.mockImplementation(async () => {
      await held;
      return new Response("late");
    });
    const saving = worker.ask("keep-one", { key });
    await vi.waitFor(() => expect(worker.fetchMock).toHaveBeenCalled());
    await worker.ask("forget");
    release();
    expect(await saving).toEqual({ error: "gone" });
    expect(worker.saved()).toEqual(["/__viewer"]);
  });

  it.each([PAGE, COVER])("tells a full device from a lost connection for %s", async (key) => {
    worker.failPut.mockImplementation(() => {
      throw new DOMException("Quota exceeded.", "QuotaExceededError");
    });
    expect(await worker.ask("keep-one", { key })).toEqual({ error: "full" });

    worker.fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await worker.ask("keep-one", { key })).toEqual({ error: "network" });
  });
});
