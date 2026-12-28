import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { response } from "@/test/http";
import {
  dropWaitingPlay,
  editWaitingPlay,
  holdWaitingPlay,
  logPlay,
  sendWaitingPlays,
  useWaitingPlays,
} from "./waiting-plays";

const values = {
  playedAt: "2026-12-28T12:00:00.000Z",
  location: "Lake house",
  savedLocationId: null,
  duration: null,
  notes: "",
  outcome: null,
  players: [{ name: "Ana", playerId: undefined, isWinner: true, score: null, team: null, track: true }],
  expansionIds: [],
};
const play = (userId = "u1", gameId = "g1") => ({ userId, gameId, gameName: "Azul", values, expansions: [] });
const waiting = (userId = "u1") => renderHook(() => useWaitingPlays(userId)).result.current;
const refusal = (status: number, error = "No") =>
  ({ ok: false, status, json: async () => ({ error }) }) as unknown as Response;

let answer: (url: string, init?: RequestInit) => Promise<Response>;
const fetchMock = vi.fn((url: string, init?: RequestInit) => answer(url, init));
const offline = async () => {
  throw new TypeError("Failed to fetch");
};
const accept = async () => response({ play: { id: "p" }, repeated: false });
const bodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

describe("waiting plays", () => {
  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    answer = offline;
    holdWaitingPlay(null);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends at once with a connection, and keeps nothing", async () => {
    answer = accept;
    expect(await logPlay(play())).toBe("logged");
    expect(waiting()).toEqual([]);
  });

  it.each([502, 503, 504])("keeps the play when a proxy answers %i for the server", async (status) => {
    answer = async () => refusal(status);
    expect(await logPlay(play())).toBe("waiting");
  });

  it("does not keep what the server refuses", async () => {
    answer = async () => refusal(400, "Invalid date");
    await expect(logPlay(play())).rejects.toThrow("Invalid date");
    expect(waiting()).toEqual([]);
  });

  it("sends a kept play later, under the id of the first try", async () => {
    expect(await logPlay(play())).toBe("waiting");
    expect(waiting()).toHaveLength(1);
    expect(await sendWaitingPlays("u1")).toMatchObject({ sent: 0, refused: 0, error: { status: 0 } });
    expect(waiting()).toHaveLength(1);

    answer = accept;
    expect(await sendWaitingPlays("u1")).toEqual({ sent: 1, refused: 0 });
    expect(waiting()).toEqual([]);
    const ids = bodies().map((body) => body.clientId);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
    expect(bodies()[2]).toMatchObject({ gameId: "g1", location: "Lake house", loggedBy: "u1" });
  });

  it("never shows or sends another person's plays", async () => {
    await logPlay(play("u1"));
    fetchMock.mockClear();
    answer = accept;

    expect(waiting("u2")).toEqual([]);
    expect(await sendWaitingPlays("u2")).toEqual({ sent: 0, refused: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(waiting("u1")).toHaveLength(1);
  });

  it("stops, and keeps the plays as they are, when somebody else is signed in", async () => {
    await logPlay(play());
    await logPlay(play());
    fetchMock.mockClear();
    answer = async () => refusal(401);

    expect(await sendWaitingPlays("u1")).toMatchObject({ sent: 0, error: { status: 401 } });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(waiting().map((p) => p.refused)).toEqual([undefined, undefined]);
  });

  it("keeps a refused play with the reason, sends the rest, and tries it again only when asked", async () => {
    await logPlay(play("u1", "bad"));
    await logPlay(play("u1", "good"));
    answer = async (_, init) =>
      JSON.parse(String(init?.body)).gameId === "bad" ? refusal(400, "Pick the right Pili") : accept();

    expect(await sendWaitingPlays("u1")).toEqual({ sent: 1, refused: 1 });
    expect(waiting()).toMatchObject([{ gameId: "bad", refused: "Pick the right Pili" }]);

    fetchMock.mockClear();
    await sendWaitingPlays("u1");
    expect(fetchMock).not.toHaveBeenCalled();

    answer = accept;
    expect(await sendWaitingPlays("u1", { again: true })).toEqual({ sent: 1, refused: 0 });
  });

  it("goes on waiting when the server has trouble of its own", async () => {
    await logPlay(play());
    answer = async () => refusal(500);
    expect(await sendWaitingPlays("u1")).toEqual({ sent: 0, refused: 0 });
    expect(waiting()).toMatchObject([{ gameId: "g1" }]);
    expect(waiting()[0].refused).toBeUndefined();
  });

  it("corrects the play on the server when an earlier try had arrived", async () => {
    await logPlay(play());
    editWaitingPlay(waiting()[0].clientId, { ...values, location: "Beach" });
    fetchMock.mockClear();
    answer = async () => response({ play: { id: "p9" }, repeated: true });

    expect(await sendWaitingPlays("u1")).toEqual({ sent: 1, refused: 0 });
    const [url, init] = fetchMock.mock.calls[1];
    expect([init?.method, url]).toEqual(["PATCH", "/api/plays/p9"]);
    expect(bodies()[1]).toMatchObject({ location: "Beach", notes: null });
  });

  it("sends the change too when a play is edited on its way", async () => {
    await logPlay(play());
    const { clientId } = waiting()[0];
    fetchMock.mockClear();
    let first = true;
    answer = async () => {
      if (first) editWaitingPlay(clientId, { ...values, location: "Beach" });
      const repeated = !first;
      first = false;
      return response({ play: { id: "p" }, repeated });
    };

    expect(await sendWaitingPlays("u1")).toEqual({ sent: 1, refused: 0 });
    expect(fetchMock.mock.calls.map(([, init]) => init?.method)).toEqual(["POST", "POST", "PATCH"]);
    expect(bodies()[2].location).toBe("Beach");
    expect(waiting()).toEqual([]);
  });

  it("leaves a play alone while it is edited, and forgets a dropped one", async () => {
    await logPlay(play());
    const { clientId } = waiting()[0];
    fetchMock.mockClear();
    answer = accept;
    holdWaitingPlay(clientId);
    expect(await sendWaitingPlays("u1")).toEqual({ sent: 0, refused: 0 });

    dropWaitingPlay(clientId);
    holdWaitingPlay(null);
    expect(await sendWaitingPlays("u1")).toEqual({ sent: 0, refused: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(() => editWaitingPlay(clientId, values)).toThrow("no longer waiting");
  });

  it("says so when the device cannot keep it", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await expect(logPlay(play())).rejects.toThrow("nor keep the play on this device");
  });

  it("survives broken stored data, and follows another tab", () => {
    localStorage.setItem("waiting-plays", "{broken");
    const { result } = renderHook(() => useWaitingPlays("u1"));
    expect(result.current).toEqual([]);
    act(() => {
      localStorage.setItem("waiting-plays", JSON.stringify([{ ...play(), clientId: "c" }]));
      window.dispatchEvent(new StorageEvent("storage", { key: "waiting-plays" }));
    });
    expect(result.current).toHaveLength(1);
  });
});
