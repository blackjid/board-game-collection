import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { CollectionSection } from "./CollectionSection";

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

describe("CollectionSection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    global.fetch = vi.fn(async (url: string) => {
      if (url === "/api/settings") {
        return json({ bggUsername: "saved", syncSchedule: "manual" });
      }
      if (url === "/api/scrape-status") {
        return json({ isProcessing: true, pendingCount: 1, recentJobs: [] });
      }
      return json({ stats: { total: 0, active: 0, scraped: 0 }, lastSync: null });
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the username being typed while polling refetches settings", async () => {
    render(<CollectionSection />);
    await act(() => vi.advanceTimersByTimeAsync(0));

    const input = screen.getByLabelText("Username");
    expect(input).toHaveValue("saved");
    fireEvent.change(input, { target: { value: "typing" } });
    await act(() => vi.advanceTimersByTimeAsync(10000));

    expect(input).toHaveValue("typing");
  });
});

describe("CollectionSection username save", () => {
  it("shows an error when the failure body is not JSON", async () => {
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return {
          ok: false,
          status: 502,
          json: async () => JSON.parse("<html>Bad gateway</html>"),
        };
      }
      if (url === "/api/settings") {
        return json({ bggUsername: null, syncSchedule: "manual", autoScrapeNewGames: false });
      }
      if (url === "/api/collection/import") {
        return json({ lastSync: null, stats: { total: 0, active: 0, scraped: 0 } });
      }
      return json({ isProcessing: false, pendingCount: 0, recentJobs: [] });
    }) as never;

    render(<CollectionSection />);
    fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "bob" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 502");
  });
});
