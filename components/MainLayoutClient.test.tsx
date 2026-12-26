import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { MainLayoutClient } from "./MainLayoutClient";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => vi.unstubAllGlobals());

describe("MainLayoutClient", () => {
  it("hydrates cleanly on a phone", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    const tree = (
      <MainLayoutClient collections={[]} allGamesCount={0} user={null}>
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
