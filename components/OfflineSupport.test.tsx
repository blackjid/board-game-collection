import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

const router = { refresh: vi.fn(), push: vi.fn() };
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/" }));

import { toast } from "sonner";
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

  describe("waiting plays", () => {
    const play = { clientId: "c", userId: "u1", gameId: "g", gameName: "Azul", expansions: [], values: { players: [] } };
    beforeEach(() => localStorage.setItem("waiting-plays", JSON.stringify([play])));
    afterEach(() => {
      localStorage.clear();
      vi.unstubAllGlobals();
      vi.mocked(toast.error).mockClear();
    });

    it("sends them once the connection is back", async () => {
      const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ play: { id: "p" } }) }));
      vi.stubGlobal("fetch", fetchMock);
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      render(<OfflineSupport viewer="u1" />);
      // About the connection alone: the way to the plays page counts what waits
      expect(screen.getByRole("status")).toHaveTextContent(/^Offline$/);
      expect(fetchMock).not.toHaveBeenCalled();

      connection(true);
      await vi.waitFor(() => expect(router.refresh).toHaveBeenCalledOnce());
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(toast.success).toHaveBeenCalledWith("Waiting play sent");
      expect(localStorage.getItem("waiting-plays")).toBeNull();
    });

    it("says once that one needs a fix, with the way there", async () => {
      const fetchMock = vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: "Which Pili?" }) }));
      vi.stubGlobal("fetch", fetchMock);
      render(<OfflineSupport viewer="u1" />);
      await vi.waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
      const [message, options] = vi.mocked(toast.error).mock.calls[0];
      expect(message).toBe("1 play needs a fix");
      (options!.action as unknown as { onClick: () => void }).onClick();
      expect(router.push).toHaveBeenCalledWith("/plays");
      expect(screen.queryByRole("status")).toBeNull();

      connection(true);
      expect(fetchMock).toHaveBeenCalledOnce();
    });
  });
});
