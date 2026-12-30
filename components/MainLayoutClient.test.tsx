import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { MainLayoutClient } from "./MainLayoutClient";

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => vi.unstubAllGlobals());

describe("MainLayoutClient", () => {
  it.each([
    ["/pick", false],
    ["/pick/lists/party", false],
    ["/pick/join", false],
    ["/", true],
  ])("on %s has a sidebar: %s", (path, expected) => {
    pathname.current = path;
    const html = renderToString(
      <MainLayoutClient collections={[]} user={null}>
        <p>page</p>
      </MainLayoutClient>
    );
    pathname.current = "/";

    expect(html.includes('data-slot="sidebar"')).toBe(expected);
  });

  it("hydrates cleanly on a phone", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    const tree = (
      <MainLayoutClient collections={[]} user={null}>
        <p>page</p>
      </MainLayoutClient>
    );
    // The server has no window width: it renders the desktop sidebar
    vi.stubGlobal("innerWidth", 1200);
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(tree);

    vi.stubGlobal("innerWidth", 390);
    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(container, tree, { onRecoverableError }));
    await act(async () => new Promise((r) => setTimeout(r, 0)));

    expect(onRecoverableError).not.toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
  });
});
