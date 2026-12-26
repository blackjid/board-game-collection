import { describe, it, expect, vi, afterEach } from "vitest";
import { ApiError, apiFetch, errorMessage, explainBggError, settleEach } from "./api-client";
import { addToCollection, removeFromCollection } from "./collection-requests";

const stub = (result: unknown) => {
  const fetchMock = vi.fn().mockResolvedValue(result);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};
const caught = (promise: Promise<unknown>) => promise.then(() => null, (e: unknown) => e as ApiError);

afterEach(() => vi.unstubAllGlobals());

describe("apiFetch", () => {
  it("returns the parsed body", async () => {
    const fetchMock = stub(new Response('{"a":1}'));

    await expect(apiFetch("/api/x")).resolves.toEqual({ a: 1 });
    expect(fetchMock).toHaveBeenCalledWith("/api/x");
  });

  it("encodes a JSON body and passes the signal through", async () => {
    const fetchMock = stub(new Response("{}"));
    const { signal } = new AbortController();

    await apiFetch("/api/x", { method: "POST", body: { a: 1 }, signal });

    expect(fetchMock).toHaveBeenCalledWith("/api/x", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"a":1}',
      signal,
    });
  });

  it("throws the server's error, status and code", async () => {
    stub(new Response('{"error":"Slow down","code":"BGG_RATE_LIMITED"}', { status: 429 }));

    const error = await caught(apiFetch("/api/x"));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: "Slow down", status: 429, code: "BGG_RATE_LIMITED" });
  });

  it("copes with a non-JSON error body", async () => {
    stub(new Response("<html>Bad gateway</html>", { status: 502 }));

    await expect(caught(apiFetch("/api/x"))).resolves.toMatchObject({
      message: "Request failed (HTTP 502)",
      status: 502,
    });
  });

  it("reads an empty success body as null", async () => {
    stub(new Response(null, { status: 204 }));

    await expect(apiFetch("/api/x", { method: "DELETE" })).resolves.toBeNull();
  });

  it("reports an unreachable server as status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    await expect(caught(apiFetch("/api/x"))).resolves.toMatchObject({ status: 0 });
  });

  it("lets an abort through as is", async () => {
    const abort = new DOMException("Aborted", "AbortError");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(abort));

    await expect(apiFetch("/api/x")).rejects.toBe(abort);
  });
});

describe("messages", () => {
  it("words an expired session and the BGG errors plainly", () => {
    expect(errorMessage(new ApiError("Unauthorized", 401))).toMatch(/session has expired/);
    expect(explainBggError(new ApiError("x", 503, "BGG_QUEUED"))).toMatch(/still preparing/);
  });

  it("hides the text of unexpected errors behind the fallback", () => {
    expect(errorMessage(new TypeError("x is undefined"), "Failed to save")).toBe("Failed to save");
  });
});

describe("settleEach", () => {
  it("runs every item and returns the failed ones", async () => {
    const run = vi.fn(async (n: number) => {
      if (n % 2) throw new Error(`no ${n}`);
    });

    const { failed, error } = await settleEach([1, 2, 3, 4], run);

    expect(run).toHaveBeenCalledTimes(4);
    expect(failed).toEqual([1, 3]);
    expect(error).toEqual(new Error("no 3"));
  });
});

describe("collection requests", () => {
  const answer = (error: string, status: number) =>
    stub(new Response(JSON.stringify({ error }), { status }));

  it("treats an outcome that already holds as done", async () => {
    answer("Game is not in this collection", 404);
    await expect(removeFromCollection("c", "g")).resolves.toBeUndefined();
    answer("Game is already in this collection", 400);
    await expect(addToCollection("c", { gameId: "g" })).resolves.toBeUndefined();
  });

  it("passes other failures on", async () => {
    answer("Collection not found", 404);
    await expect(removeFromCollection("c", "g")).rejects.toThrow("Collection not found");
  });
});
