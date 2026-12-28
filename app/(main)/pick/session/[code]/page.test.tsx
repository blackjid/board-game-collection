import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import SessionPage from "./page";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";

const replace = vi.fn();
// Stable, like the real router: the page reloads when it changes
const router = { push: vi.fn(), replace };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/pick/session/ABC123",
}));
// The page's socket listeners, to send it updates
const listeners: Record<string, (data: unknown) => void> = {};
vi.mock("@/lib/socket-client", () => ({
  getSocket: () => ({
    connected: false,
    on: (event: string, listener: (data: unknown) => void) => (listeners[event] = listener),
    off: vi.fn(),
    emit: vi.fn(),
  }),
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn(),
}));

const open = async () => {
  stubBrowser();
  window.scrollTo = vi.fn();
  await act(async () => {
    render(<SessionPage params={Promise.resolve({ code: "ABC123" })} />);
  });
};
afterEach(() => vi.unstubAllGlobals());

const player = { id: "p1", name: "Ana", isHost: true, status: "picking", progress: 0 };
const session = response({
  me: { playerId: "p1", votedGameIds: [] },
  session: { code: "ABC123", hostName: "Ana", status: "active", startedAt: "2026-01-01" },
  players: [player],
  games: [{ id: "g", name: "Azul", categories: [], mechanics: [] }],
});

describe("pick session page", () => {
  it("shows the server's words when a vote is refused, away from the buttons", async () => {
    stubFetch({
      "GET /api/pick/sessions/ABC123": session,
      "POST /api/pick/sessions/ABC123/vote": failure("Voting is closed", 409),
    });
    await open();

    await act(async () => {
      fireEvent.keyDown(window, { key: "ArrowRight" });
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Voting is closed");
    expect(alert.style.top).not.toBe("");
    expect(alert.className).not.toContain("bottom-4");
  });

  it("offers a retry when the session cannot be loaded", async () => {
    stubFetch({ "GET /api/pick/sessions/ABC123": failure("Down") });
    await open();

    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load the session");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  const calls = (fetchMock: ReturnType<typeof stubFetch>, action: string) =>
    fetchMock.mock.calls.filter(([url]) => url.endsWith(`/${action}`)).length;

  it("counts a double tap once", async () => {
    const fetchMock = stubFetch({
      "GET /api/pick/sessions/ABC123": response({
        me: { playerId: "p1", votedGameIds: [] },
        session: { code: "ABC123", hostName: "Ana", status: "active", startedAt: "2026-01-01" },
        players: [player],
        games: ["a", "b", "c"].map((id) => ({ id, name: id, categories: [], mechanics: [] })),
      }),
    });
    await open();
    vi.useFakeTimers();
    const tap = () =>
      act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Maybe" }));
      });

    await tap();
    await tap();
    expect(calls(fetchMock, "vote")).toBe(1);

    await act(() => vi.advanceTimersByTimeAsync(250));
    await tap();
    expect(calls(fetchMock, "vote")).toBe(2);
    vi.useRealTimers();
  });

  it("asks before the host ends the session", async () => {
    const fetchMock = stubFetch({ "GET /api/pick/sessions/ABC123": session });
    await open();
    const click = (name: string | RegExp) =>
      act(async () => {
        fireEvent.click(screen.getByRole("button", { name }));
      });

    await click(/End Session/);
    await click("Cancel");
    expect(calls(fetchMock, "end")).toBe(0);

    await click(/End Session/);
    await click("End session");
    expect(calls(fetchMock, "end")).toBe(1);
  });

  it("closes the confirm when the session ends meanwhile", async () => {
    stubFetch({
      "GET /api/pick/sessions/ABC123/results": response({
        players: [player],
        session: { totalVoters: 0 },
        unanimousMatches: [],
        rankedResults: [],
      }),
      "GET /api/pick/sessions/ABC123": session,
    });
    await open();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /End Session/ }));
    });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await act(async () => {
      listeners["session-update"]({ status: "completed", players: [player] });
    });

    expect(await screen.findByText("1 player · Session ABC123")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("shows why the results are missing, with a way on", async () => {
    stubFetch({
      "GET /api/pick/sessions/ABC123/results": failure("Down"),
      "GET /api/pick/sessions/ABC123": response({
        me: null,
        session: { code: "ABC123", hostName: "Ana", status: "completed", startedAt: null },
        players: [player],
        games: [],
      }),
    });
    await open();

    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load the results");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText("Loading session...")).not.toBeInTheDocument();
  });

  it("goes back to /pick for a session that does not exist", async () => {
    stubFetch({ "GET /api/pick/sessions/ABC123": failure("Not found", 404) });
    await open();

    expect(replace).toHaveBeenCalledWith("/pick");
  });

  it("sends two must plays by button or arrow up, then no more", async () => {
    const fetchMock = stubFetch({
      "GET /api/pick/sessions/ABC123": response({
        me: { playerId: "p1", votedGameIds: ["a"], mustPlayIds: ["a"] },
        session: { code: "ABC123", hostName: "Ana", status: "active", startedAt: "2026-01-01" },
        players: [player],
        games: ["a", "b", "c"].map((id) => ({ id, name: id, categories: [], mechanics: [] })),
      }),
    });
    await open();
    expect(screen.getByText(/1 “Must play” left/)).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(window, { key: "ArrowUp" });
    });

    const votes = fetchMock.mock.calls.filter(([url]) => url.endsWith("/vote"));
    expect(votes.map(([, init]) => JSON.parse(init!.body as string))).toEqual([
      expect.objectContaining({ gameId: "b", decision: "pick" }),
    ]);
    const star = screen.getByRole("button", { name: "Must play" });
    expect(star).toHaveAttribute("aria-disabled", "true");
    // Still focusable, so the keyboard keeps its place
    expect(star).toBeEnabled();
    expect(screen.getByText("Now showing c. Must plays left: 0.")).toBeInTheDocument();
    fireEvent.click(star);
    await act(async () => {
      fireEvent.keyDown(window, { key: "ArrowUp" });
    });
    expect(calls(fetchMock, "vote")).toBe(1);
  });

  const finishedSession = response({
    me: { playerId: "p1", votedGameIds: [] },
    session: { code: "ABC123", hostName: "Ana", status: "completed", startedAt: "2026-01-01" },
    players: [player],
    games: [],
  });
  const tie = (status: "open" | "done", winnerId: string | null) =>
    response({
      players: [player],
      session: { totalVoters: 1 },
      unanimousMatches: [],
      rankedResults: [],
      tieBreak: {
        status,
        gameIds: ["a", "b"],
        voterIds: ["p1"],
        votedPlayerIds: [],
        winnerId,
        counts: winnerId ? { a: 1, b: 0 } : null,
      },
    });

  it("reads the results again on results-update, ignoring a late older answer", async () => {
    const answers: ((value: Response) => void)[] = [];
    let held = false;
    vi.stubGlobal("fetch", (url: string) => {
      if (!url.endsWith("/results")) return Promise.resolve(finishedSession);
      if (!held) return Promise.resolve(tie("open", null));
      return new Promise<Response>((resolve) => answers.push(resolve));
    });
    await open();
    expect(screen.getByText(/0 of 1 voted/)).toBeInTheDocument();

    held = true;
    await act(async () => {
      listeners["results-update"](undefined);
      listeners["results-update"](undefined);
    });
    await act(async () => answers[1](tie("done", "a")));
    await act(async () => answers[0](tie("open", null)));

    expect(screen.getByText(/wins the tie-break/)).toBeInTheDocument();
  });
});
