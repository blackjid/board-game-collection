import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { XmlApi2Client } from "./xmlapi2-client";

const EMPTY = `<?xml version="1.0" encoding="utf-8"?>
<items totalitems="0" termsofuse="https://boardgamegeek.com/xmlapi/termsofuse" pubdate="Thu, 01 Jan 2026 00:00:00 +0000">
</items>`;
const QUEUED = `<?xml version="1.0" encoding="utf-8"?>
<message>
  Your request for this collection has been accepted and will be processed. Please try again later for access.
</message>`;
const INVALID_USER = `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<errors>
  <error>
    <message>Invalid username specified</message>
  </error>
</errors>`;
const TRUNCATED = `<?xml version="1.0"?><items totalitems="2"><item objectid="1" subtype="boardgame"><name>A</name>`;

const respond = (status: number, body = "", headers: Record<string, string> = {}) =>
  ({
    status,
    text: () => Promise.resolve(body),
    headers: { get: (name: string) => headers[name] ?? null },
  }) as unknown as Response;

describe("XmlApi2Client errors", () => {
  let client: XmlApi2Client;

  beforeEach(() => {
    vi.useFakeTimers();
    client = new XmlApi2Client("token", 0);
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Run a call to completion, skipping over retry delays */
  async function settle<T>(promise: Promise<T>) {
    const result = promise.then(
      (value) => ({ value, error: undefined }),
      (error) => ({ value: undefined, error })
    );
    await vi.runAllTimersAsync();
    return result;
  }

  // There is no separate expansions request that could fail on its own and
  // make expansions look sold: one call asks for everything owned
  it("asks for base games and expansions in one collection request", async () => {
    vi.mocked(fetch).mockResolvedValue(respond(200, EMPTY));

    await settle(client.getCollection("u"));

    expect(fetch).toHaveBeenCalledTimes(1);
    const url = String(vi.mocked(fetch).mock.calls[0][0]);
    expect(url).toContain("own=1");
    expect(url).not.toContain("subtype");
  });

  const item = (attrs: string) => `<item ${attrs} subtype="boardgame"><name>A</name></item>`;

  it.each([
    ["shorter than it says", `totalitems="3">${item('objectid="1"')}`],
    ["holding an item without an id", `totalitems="2">${item('objectid="1"')}${item("")}`],
  ])("marks a collection %s as incomplete", async (_, rest) => {
    vi.mocked(fetch).mockResolvedValue(respond(200, `<items ${rest}</items>`));

    const { value } = await settle(client.getCollection("u"));

    expect(value).toMatchObject({ complete: false, games: [{ id: "1" }] });
  });

  it("still rejects a count with no items at all", async () => {
    vi.mocked(fetch).mockResolvedValue(respond(200, `<items totalitems="3"></items>`));

    const { error } = await settle(client.getCollection("u"));

    expect(error).toMatchObject({ code: "BGG_UPSTREAM" });
  });

  it("spaces out calls made at the same time", async () => {
    const limited = new XmlApi2Client("token", 500);
    const sentAt: number[] = [];
    vi.mocked(fetch).mockImplementation(async () => {
      sentAt.push(Date.now());
      return respond(200, EMPTY);
    });

    await settle(Promise.all(["a", "b", "c"].map((u) => limited.getCollection(u))));

    expect(sentAt.map((t) => t - sentAt[0])).toEqual([0, 500, 1000]);
  });

  it("returns [] for a valid empty collection", async () => {
    vi.mocked(fetch).mockResolvedValue(respond(200, EMPTY));
    expect((await settle(client.getCollection("u"))).value).toEqual({ games: [], complete: true });
  });

  it.each([
    ["202 forever", respond(202, QUEUED), "BGG_QUEUED", 8],
    ["429 forever", respond(429), "BGG_RATE_LIMITED", 4],
    ["503 forever", respond(503), "BGG_UPSTREAM", 4],
    ["401", respond(401), "BGG_AUTH", 1],
    ["invalid username", respond(200, INVALID_USER), "BGG_INVALID_USER", 1],
    ["HTML page", respond(200, "<html><body>Oops</body></html>"), "BGG_UPSTREAM", 1],
    ["truncated XML", respond(200, TRUNCATED), "BGG_UPSTREAM", 1],
  ])("throws on %s", async (_name, response, code, calls) => {
    vi.mocked(fetch).mockResolvedValue(response);

    const { error } = await settle(client.getCollection("u"));

    expect(error).toMatchObject({ name: "BggError", code });
    expect(fetch).toHaveBeenCalledTimes(calls);
  });

  it.each([
    ["an HTML page", respond(200, "<html><body>Oops</body></html>"), true],
    ["truncated XML", respond(200, TRUNCATED), true],
    ["a 400", respond(400), true],
    ["a 503", respond(503), false],
  ])("tells a bad answer from a passing problem: %s", async (_name, response, badAnswer) => {
    vi.mocked(fetch).mockResolvedValue(response);

    expect((await settle(client.getCollection("u"))).error).toMatchObject({ badAnswer });
  });

  it("retries network errors, then reports upstream", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("ECONNRESET"));

    const { error } = await settle(client.getCollection("u"));

    expect(error).toMatchObject({ code: "BGG_UPSTREAM" });
    expect(error.message).toContain("ECONNRESET");
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("waits out a queued export for longer than three tries", async () => {
    for (let i = 0; i < 6; i++) {
      vi.mocked(fetch).mockResolvedValueOnce(respond(202, QUEUED));
    }
    vi.mocked(fetch).mockResolvedValueOnce(respond(200, EMPTY));

    expect((await settle(client.getCollection("u"))).value).toEqual({ games: [], complete: true });
    expect(fetch).toHaveBeenCalledTimes(7);
  });

  it("honours Retry-After", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(respond(429, "", { "Retry-After": "30" }))
      .mockResolvedValueOnce(respond(200, EMPTY));

    const promise = client.getCollection("u");
    await vi.advanceTimersByTimeAsync(29_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await expect(promise).resolves.toEqual({ games: [], complete: true });
  });

  it("gives up at once on a very long Retry-After and passes it on", async () => {
    vi.mocked(fetch).mockResolvedValue(respond(429, "", { "Retry-After": "3600" }));

    const { error } = await settle(client.getCollection("u"));

    expect(error).toMatchObject({ code: "BGG_RATE_LIMITED", retryAfterMs: 3_600_000 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["details", (c: XmlApi2Client) => c.getGameDetails("1")],
    ["versions", (c: XmlApi2Client) => c.getGamesDetails(["1"], { versions: true })],
    ["search", (c: XmlApi2Client) => c.search("x")],
    ["hot", (c: XmlApi2Client) => c.getHotGames()],
  ])("%s throws instead of returning empty", async (_name, call) => {
    vi.mocked(fetch).mockResolvedValue(respond(401));
    expect((await settle<unknown>(call(client))).error).toMatchObject({ code: "BGG_AUTH" });
  });

  it("throws when totalitems promises games that are missing", async () => {
    vi.mocked(fetch).mockResolvedValue(respond(200, `<items totalitems="50"></items>`));

    expect((await settle(client.getCollection("u"))).error).toMatchObject({
      code: "BGG_UPSTREAM",
    });
  });

  describe("request queue", () => {
    /** Requests that stay open until answered by hand */
    const open: { url: string; answer: () => void }[] = [];
    const manual = (url: unknown) =>
      new Promise<Response>((resolve) =>
        open.push({ url: String(url), answer: () => resolve(respond(200, EMPTY)) })
      );
    const name = (url: string) => new URL(url).searchParams.get("username") ?? "search";

    beforeEach(() => {
      open.length = 0;
      vi.mocked(fetch).mockImplementation(manual);
    });

    it("has one background request at a time, and does not make search wait for it", async () => {
      const limited = new XmlApi2Client("token", 500);
      const calls = [limited.getCollection("a"), limited.getCollection("b"), limited.search("x")];
      const sent = () => open.map((request) => name(request.url));

      await vi.advanceTimersByTimeAsync(499);
      expect(sent()).toEqual(["a"]);
      await vi.advanceTimersByTimeAsync(1);
      expect(sent()).toEqual(["a", "search"]); // while "a" is still in flight
      await vi.advanceTimersByTimeAsync(5_000);
      expect(sent()).toEqual(["a", "search"]);

      open.shift()!.answer();
      await vi.advanceTimersByTimeAsync(500);
      expect(sent()).toEqual(["search", "b"]);

      open.shift()!.answer();
      open.shift()!.answer();
      await Promise.all(calls);
    });

    it("lets a user-facing call through while a background one is slow", async () => {
      const background = client.getCollection("a");

      await expect(client.urgentRequest(async () => "ran", 1_000)).resolves.toBe("ran");

      await vi.advanceTimersByTimeAsync(0);
      open[0].answer();
      await background;
    });

    it("gives up on a request whose turn does not come in time", async () => {
      let finish!: () => void;
      const first = client.urgentRequest(() => new Promise<void>((done) => (finish = done)), 1_000);
      const late = client.urgentRequest(async () => "ran", 1_000).catch((error) => error.message);

      await vi.advanceTimersByTimeAsync(1_000);
      expect(await late).toMatch(/timed out/);

      finish();
      await first;
      // The queue is free again
      await expect(client.urgentRequest(async () => "ran", 1_000)).resolves.toBe("ran");
    });

    it("cuts a hung request off after 30s and lets the next one through", async () => {
      vi.mocked(fetch)
        .mockImplementationOnce(
          (_url, init) =>
            new Promise((_resolve, reject) => {
              init!.signal!.addEventListener("abort", () => reject(new Error("aborted")));
            })
        )
        .mockResolvedValue(respond(200, EMPTY));

      const calls = [client.getCollection("a"), client.getCollection("b")];
      await vi.advanceTimersByTimeAsync(29_000);
      expect(fetch).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3_000);

      await expect(Promise.all(calls)).resolves.toMatchObject([{ games: [] }, { games: [] }]);
    });
  });

  describe("time budget", () => {
    it("covers reading the body, not only the headers", async () => {
      vi.mocked(fetch).mockImplementation(
        async (_url, init) =>
          ({
            ...respond(200),
            text: () =>
              new Promise<string>((_resolve, reject) => {
                init!.signal!.addEventListener("abort", () => reject(new Error("aborted")));
              }),
          }) as Response
      );

      const { error } = await settle(client.getCollection("u"));

      expect(error).toMatchObject({ code: "BGG_UPSTREAM" });
      expect(error!.message).toContain("timed out");
    });

    /** A request that only ends when aborted */
    const hang = (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init!.signal!.addEventListener("abort", () => reject(new Error("aborted")));
      });

    it.each([
      ["a collection", 60_000, (c: XmlApi2Client) => c.getCollection("u")],
      ["a search", 10_000, (c: XmlApi2Client) => c.search("x")],
    ])("gives up on a hung request for %s after %i ms", async (_name, budget, call) => {
      vi.mocked(fetch).mockImplementation(hang);

      const start = Date.now();
      const { error } = await settle<unknown>(call(client));

      expect(error).toMatchObject({ code: "BGG_UPSTREAM" });
      expect(Date.now() - start).toBe(budget);
    });

    it("does not sleep past the budget of a search", async () => {
      vi.mocked(fetch).mockResolvedValue(respond(429, "", { "Retry-After": "15" }));

      const { error } = await settle(client.search("x"));

      expect(error).toMatchObject({ code: "BGG_RATE_LIMITED", retryAfterMs: 15_000 });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("returns search results without thumbnails when they take too long", async () => {
      vi.mocked(fetch)
        .mockResolvedValueOnce(
          respond(200, `<items><item type="boardgame" id="1"><name value="A"/></item></items>`)
        )
        .mockImplementation(hang);

      const start = Date.now();
      const { value } = await settle(client.search("x"));

      expect(value).toMatchObject([{ id: "1", thumbnail: null }]);
      expect(Date.now() - start).toBe(10_000);
    });
  });
});
