import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MainLayoutClient } from "./MainLayoutClient";
import { PageHeader } from "./PageHeader";
import { HomeClient } from "./HomeClient";
import { SidebarProvider } from "./ui/sidebar";
import { stubBrowser } from "@/test/http";
import type { SidebarCollection } from "@/lib/collections";

vi.mock("./ThemeSwitcher", () => ({ ThemeSwitcher: () => <button>Toggle theme</button> }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("the phone's sheet", () => {
  beforeEach(() => {
    stubBrowser();
    vi.stubGlobal("innerWidth", 390);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("opens from the title with lists, Settings and the account; Escape gives focus back", async () => {
    render(
      <MainLayoutClient
        collections={[{ id: "l1", name: "Party", slug: "party", type: "manual", gameCount: 2 } as SidebarCollection]}
        user={{ id: "u", name: "Ann", email: "a@b.c", role: "admin" }}
      >
        <PageHeader title="Games" sheetLabel="Show lists" />
      </MainLayoutClient>
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName("Games");

    const button = screen.getByRole("button", { name: "Show lists" });
    button.focus();
    fireEvent.click(button);
    const sheet = await screen.findByRole("dialog", { name: "Lists" });
    for (const name of [/party/i, /settings/i]) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
    expect(sheet).toHaveTextContent("Ann");

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("is not offered on a share view", () => {
    render(
      <SidebarProvider>
        <HomeClient
          games={[]}
          totalGames={0}
          collectionName="Party"
          currentUser={null}
          selectedCollection={null}
          initialViewMode="card"
          initialCardSize={4}
          isSharedView
        />
      </SidebarProvider>
    );

    expect(screen.queryByRole("button", { name: "Show lists" })).not.toBeInTheDocument();
  });
});
