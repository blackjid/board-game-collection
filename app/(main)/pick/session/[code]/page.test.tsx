import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import SessionPage from "./page";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";

const push = vi.fn();
// Stable, like the real router: the page reloads when it changes
const router = { push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/socket-client", () => ({
  getSocket: () => ({ connected: false, on: vi.fn(), off: vi.fn(), emit: vi.fn() }),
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

  it("goes back to /pick for a session that does not exist", async () => {
    stubFetch({ "GET /api/pick/sessions/ABC123": failure("Not found", 404) });
    await open();

    expect(push).toHaveBeenCalledWith("/pick");
  });
});
