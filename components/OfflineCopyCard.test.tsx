import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { setOfflineCopy, updateOfflineCopy } from "@/lib/offline-copy";
import { stubFetch, response } from "@/test/http";
import { OfflineCopyCard } from "./OfflineCopyCard";

const HOUR = 60 * 60 * 1000;
type Message = { type: string; key?: string; since?: number; viewer?: string };

/** What the service worker would answer */
let answers: Record<string, (message: Message) => unknown>;
const sent: Message[] = [];
const types = () => sent.map(({ type }) => type);
const saved = (ago = 0) => ({ games: 97, size: 16_400_000, savedAt: Date.now() - ago, missing: 0 });

const toggle = () => screen.getByRole("switch", { name: "Keep the collection on this device" });
const button = (name: string) => screen.findByRole("button", { name });

describe("OfflineCopyCard", () => {
  let fetchMock: ReturnType<typeof stubFetch>;
  beforeEach(() => {
    sent.length = 0;
    localStorage.clear();
    fetchMock = stubFetch({ "GET /api/offline": response({ games: 97, pages: ["/a", "/b"], images: [] }) });
    answers = {
      copy: () => null,
      keep: () => ({ todo: ["/a", "/b"] }),
      "keep-one": () => ({}),
      kept: () => saved(),
      forget: () => null,
    };
    vi.stubGlobal("MessageChannel", class {
      port1 = { onmessage: (() => {}) as (event: { data: unknown }) => void };
      port2 = { postMessage: (data: unknown) => this.port1.onmessage({ data }) };
    });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        ready: Promise.resolve({
          active: {
            postMessage: async (message: Message, [port]: { postMessage: (data: unknown) => void }[]) => {
              sent.push(message);
              port.postMessage(await answers[message.type](message));
            },
          },
        }),
      },
    });
  });
  afterEach(async () => {
    await act(() => setOfflineCopy("u1", false));
    Reflect.deleteProperty(navigator, "serviceWorker");
    vi.unstubAllGlobals();
  });

  it("does nothing until switched on", async () => {
    render(<OfflineCopyCard userId="u1" />);
    await act(async () => {});
    expect(toggle()).not.toBeChecked();
    expect(sent).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves everything once on, showing how far it is and then the size", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    answers["keep-one"] = async ({ key }) => {
      if (key === "/b") await held;
      return {};
    };
    render(<OfflineCopyCard userId="u1" />);
    fireEvent.click(toggle());

    expect(await screen.findByText("Saving 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "1");
    release();
    expect(await screen.findByText(/^97 games, 16 MB\. Updated /)).toBeInTheDocument();
    expect(sent.find(({ type }) => type === "keep")).toMatchObject({ viewer: "u1", pages: ["/a", "/b"] });
  });

  it("leaves a recent copy alone, and brings an old one up to date", async () => {
    await setOfflineCopy("u1", true);
    sent.length = 0;
    answers.copy = () => saved(HOUR);
    await updateOfflineCopy("u1");
    expect(types()).toEqual(["copy"]);

    answers.copy = () => saved(7 * HOUR);
    await updateOfflineCopy("u1");
    expect(types()).toContain("kept");
  });

  it("fetches everything again when asked to", async () => {
    render(<OfflineCopyCard userId="u1" />);
    fireEvent.click(toggle());
    const update = await button("Update now");
    sent.length = 0;
    answers.copy = () => saved();
    fireEvent.click(update);
    await waitFor(() => expect(types()).toContain("kept"));
    expect(sent.find(({ type }) => type === "keep")!.since).toBeGreaterThan(Date.now() - HOUR);
  });

  it("stops when the connection is lost, and goes on when asked", async () => {
    answers["keep-one"] = () => ({ error: "network" });
    render(<OfflineCopyCard userId="u1" />);
    fireEvent.click(toggle());
    expect(await screen.findByText(/The connection was lost/)).toBeInTheDocument();
    expect(types()).not.toContain("kept");

    answers["keep-one"] = () => ({});
    fireEvent.click(await button("Try again"));
    expect(await screen.findByText(/^97 games/)).toBeInTheDocument();
    expect(screen.queryByText(/The connection was lost/)).toBeNull();
  });

  it("says so when the device is out of space", async () => {
    answers["keep-one"] = () => ({ error: "full" });
    render(<OfflineCopyCard userId="u1" />);
    fireEvent.click(toggle());
    expect(await screen.findByText(/out of space/)).toBeInTheDocument();
    expect(screen.queryByText(/The connection was lost/)).toBeNull();
    expect(types()).not.toContain("kept");
    expect(await button("Try again")).toBeInTheDocument();
  });

  it("saves nothing when switched off while the list is on its way", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const answer = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (...args) => {
      await held;
      return answer(...args);
    });
    const on = setOfflineCopy("u1", true);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await setOfflineCopy("u1", false);
    release();
    await on;
    expect(types()).toEqual(["copy", "forget"]);
  });

  it("removes what was listed when switched off during that", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    answers.keep = async () => {
      await held;
      return { todo: ["/a", "/b"] };
    };
    const on = setOfflineCopy("u1", true);
    await waitFor(() => expect(types()).toContain("keep"));
    await setOfflineCopy("u1", false);
    release();
    await on;
    expect(types()).toEqual(["copy", "keep", "forget", "forget"]);
  });

  it("removes the copy when switched off, also halfway", async () => {
    answers["keep-one"] = () => new Promise((resolve) => setTimeout(resolve, 5, { error: "gone" }));
    render(<OfflineCopyCard userId="u1" />);
    fireEvent.click(toggle());
    await screen.findByText("Saving 0 of 2");
    fireEvent.click(toggle());
    await waitFor(() => expect(types()).toContain("forget"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(types()).not.toContain("kept");
    expect(screen.queryByText(/Saving/)).toBeNull();
  });

  it("is each user's own choice", async () => {
    await setOfflineCopy("u1", true);
    sent.length = 0;
    render(<OfflineCopyCard userId="u2" />);
    await act(async () => {});
    expect(toggle()).not.toBeChecked();
    expect(sent).toEqual([]);
  });

  it("says so when the browser has no service worker", async () => {
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: undefined });
    render(<OfflineCopyCard userId="u1" />);
    fireEvent.click(toggle());
    expect(await screen.findByText(/cannot save the app for offline use/)).toBeInTheDocument();
  });
});
