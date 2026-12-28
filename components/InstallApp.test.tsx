import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { InstallApp } from "./InstallApp";
import { SidebarProvider } from "@/components/ui/sidebar";
import { CAPTURE_INSTALL_PROMPT } from "@/lib/install-prompt-script";

const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/146.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/605.1.15";
const DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) Chrome/146.0 Safari/537.36";

let installed = false;

const show = (userAgent: string) => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  render(<SidebarProvider><InstallApp /></SidebarProvider>);
};

const offer = (prompt: () => Promise<unknown>) =>
  act(() => {
    window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt }));
  });

const button = () => screen.queryByRole("button", { name: "Install app" });

describe("InstallApp", () => {
  // The layout's inline script; once, or its listeners add up
  new Function(CAPTURE_INSTALL_PROMPT)();

  beforeEach(() => {
    installed = false;
    window.__installPrompt = null;
    window.matchMedia = vi.fn((query: string) => ({
      matches: installed && query.includes("standalone"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => vi.restoreAllMocks());

  it("opens the browser's prompt when there is one", async () => {
    const prompt = vi.fn().mockResolvedValue({ outcome: "accepted" });
    show(DESKTOP);
    expect(button()).toBeNull();

    offer(prompt);
    await act(async () => fireEvent.click(button()!));

    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button()).toBeNull();
  });

  it("explains the steps on a phone whose browser made no offer", async () => {
    show(ANDROID);
    await act(async () => fireEvent.click(button()!));
    expect(await screen.findByText(/Add to Home screen/)).toBeInTheDocument();
  });

  it("explains the steps when the prompt does not open", async () => {
    show(ANDROID);
    offer(() => Promise.reject(new Error("NotAllowedError")));
    await act(async () => fireEvent.click(button()!));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("names the Share menu on an iPhone", async () => {
    show(IPHONE);
    await act(async () => fireEvent.click(button()!));
    expect(await screen.findByText(/Share menu/)).toBeInTheDocument();
  });

  it("is hidden in the installed app", () => {
    installed = true;
    show(ANDROID);
    expect(button()).toBeNull();
  });
});
