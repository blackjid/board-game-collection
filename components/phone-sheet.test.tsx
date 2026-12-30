import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { AccountClient } from "./AccountClient";
import { AccountMenu } from "./AccountMenu";
import { MainLayoutClient } from "./MainLayoutClient";
import { PageHeader } from "./PageHeader";
import { HomeClient } from "./HomeClient";
import { SidebarProvider } from "./ui/sidebar";
import { gameData } from "@/test/factories";
import { ViewerContext } from "@/lib/signed-in";
import { stubBrowser } from "@/test/http";
import type { SidebarCollection } from "@/lib/collections";

vi.mock("./ThemeSwitcher", () => ({ ThemeSwitcher: () => <button>Toggle theme</button> }));
vi.mock("next/navigation", async () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: (await import("@/test/search-params")).useSearchParams,
}));

describe("the phone's panel of lists", () => {
  beforeEach(() => {
    stubBrowser();
    vi.stubGlobal("innerWidth", 390);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("opens from the title with lists only; Escape gives focus back", async () => {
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
    expect(within(sheet).getByRole("link", { name: /party/i })).toHaveAttribute("href", "/lists/party");
    expect(within(sheet).queryByRole("link", { name: /settings/i })).not.toBeInTheDocument();
    expect(sheet).not.toHaveTextContent("Ann");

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

describe("a phone's search", () => {
  beforeEach(() => {
    stubBrowser();
    vi.stubGlobal("innerWidth", 390);
  });
  afterEach(() => vi.unstubAllGlobals());

  const games = ["Azul", "Catan"].map((name, i) => gameData({ id: String(i), name }));
  const show = (list: typeof games) =>
    render(
      <SidebarProvider>
        <HomeClient
          games={list}
          totalGames={list.length}
          collectionName="Our games"
          currentUser={null}
          selectedCollection={null}
          initialViewMode="card"
          initialCardSize={4}
        />
      </SidebarProvider>
    );

  // The header has one too, for wider windows: CSS shows one of them
  const phoneButton = () => document.querySelector<HTMLElement>("[data-bar-button]")!;

  it("takes the bar's place, focused, and gives the focus back", async () => {
    show(games);
    fireEvent.click(phoneButton());
    const search = within(screen.getByRole("search"));
    const field = search.getByRole("textbox", { name: "Search games" });
    expect(field).toHaveFocus();

    fireEvent.change(field, { target: { value: "cat" } });
    expect(screen.queryByText("Azul")).not.toBeInTheDocument();
    expect(screen.getAllByText("Catan")).not.toHaveLength(0);

    fireEvent.click(search.getByRole("button", { name: "Clear search" }));
    expect(screen.getAllByText("Azul")).not.toHaveLength(0);
    await waitFor(() => expect(phoneButton()).toHaveFocus());
  });

  it("is not there with nothing to search", () => {
    show([]);
    expect(phoneButton()).toBeNull();
  });

  it("says in the menu what Pick picks from", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    show(games);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Pick from Our games" })).toHaveAttribute("href", "/pick");
  });
});

describe("a phone's filters", () => {
  beforeEach(() => {
    stubBrowser();
    vi.stubGlobal("innerWidth", 390);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("are a dialog with the order too, which is not in the menu", async () => {
    render(
      <SidebarProvider>
        <HomeClient
          games={[
            gameData({ id: "1", name: "Azul", minPlayers: 2, maxPlayers: 4 }),
            gameData({ id: "2", name: "Dixit", minPlayers: 3, maxPlayers: 6 }),
          ]}
          totalGames={2}
          collectionName="Our games"
          currentUser={null}
          selectedCollection={null}
          initialViewMode="card"
          initialCardSize={4}
        />
      </SidebarProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Filters and order" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Filter and sort" }));

    fireEvent.click(within(dialog.getByRole("group", { name: "Players" })).getByRole("button", { name: "6" }));
    fireEvent.click(dialog.getByRole("button", { name: "Order: Ascending" }));
    expect(dialog.getByRole("button", { name: "Order: Descending" })).toBeInTheDocument();
    fireEvent.change(dialog.getByRole("combobox", { name: "Sort by" }), { target: { value: "rating" } });
    expect(window.location.search).toContain("sort=rating");

    fireEvent.click(dialog.getByRole("button", { name: "Show 1 game" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText("Azul")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    await screen.findByRole("menu");
    expect(screen.queryByRole("menuitemradio", { name: "Rating" })).not.toBeInTheDocument();
  });
});

describe("the account on a phone", () => {
  beforeEach(() => {
    stubBrowser();
    vi.stubGlobal("innerWidth", 390);
  });
  afterEach(() => vi.unstubAllGlobals());

  const show = (viewer: string | null) =>
    render(
      <ViewerContext value={viewer}>
        <SidebarProvider>
          <AccountMenu />
        </SidebarProvider>
      </ViewerContext>
    );

  it.each([
    ["u", "Account and settings"],
    [null, "App settings"],
  ])("is in the menu (viewer %s)", async (viewer, name) => {
    show(viewer);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name })).toHaveAttribute("href", "/account");
  });

  it("shows each person only what they can open", () => {
    const page = (user: React.ComponentProps<typeof AccountClient>["user"]) =>
      render(
        <SidebarProvider>
          <AccountClient user={user} />
        </SidebarProvider>
      );
    const links = () =>
      within(screen.getByRole("main")).queryAllByRole("link").map((link) => link.getAttribute("href"));

    const admin = page({ name: "Ann", email: "a@b.c", role: "admin" });
    expect(links()).toEqual(["/profile", "/settings"]);
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
    admin.unmount();

    const member = page({ name: null, email: "bo@b.c", role: "user" });
    expect(links()).toEqual(["/profile"]);
    expect(screen.getByText("bo")).toBeInTheDocument();
    member.unmount();

    page(null);
    expect(links()).toEqual(["/login"]);
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
  });
});
