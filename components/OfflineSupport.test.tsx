import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/" }));

import { OfflineSupport } from "./OfflineSupport";

const connection = (online: boolean) => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? "online" : "offline"));
  });
};

const savedOn = (date: Date) => {
  performance.getEntriesByType = vi.fn(() => [
    { serverTiming: [{ name: "saved", duration: date.getTime() }] },
  ]) as unknown as typeof performance.getEntriesByType;
};

describe("OfflineSupport", () => {
  const { getEntriesByType } = performance;
  afterEach(() => {
    performance.getEntriesByType = getEntriesByType;
    vi.restoreAllMocks();
    router.refresh.mockClear();
  });

  it("says nothing with a connection", () => {
    render(<OfflineSupport viewer={null} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("follows the connection", () => {
    render(<OfflineSupport viewer={null} />);
    connection(false);
    expect(screen.getByRole("status")).toHaveTextContent("Offline");
    connection(true);
    expect(screen.queryByRole("status")).toBeNull();
    // The page was the server's own: nothing to replace
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("dates a saved copy, and replaces it once back online", () => {
    savedOn(new Date(2026, 11, 27, 14, 30));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<OfflineSupport viewer="u1" />);
    expect(screen.getByRole("status")).toHaveTextContent("Offline · saved 27 Dec, 14:30");
    connection(true);
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says so when a silent server was given up on", () => {
    savedOn(new Date(2026, 11, 27, 14, 30));
    render(<OfflineSupport viewer="u1" />);
    expect(screen.getByRole("status")).toHaveTextContent("No connection to the server · saved");
  });

  it("sends waiting plays once the connection is back, and points to them until then", async () => {
    const play = { clientId: "c", userId: "u1", gameId: "g", gameName: "Azul", expansions: [], values: { players: [] } };
    localStorage.setItem("waiting-plays", JSON.stringify([play]));
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ play: { id: "p" } }) }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<OfflineSupport viewer="u1" />);
    expect(screen.getByRole("status")).toHaveTextContent("Offline · 1 play waiting to be sent");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/plays");
    expect(fetchMock).not.toHaveBeenCalled();

    connection(true);
    await vi.waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(router.refresh).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
