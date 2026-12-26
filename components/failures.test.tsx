// Failed requests must be shown, and must not look like success
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import {
  CreateListDialog,
  DeleteListDialog,
  DuplicateListDialog,
  EditListDialog,
  ShareListDialog,
} from "./ListDialogs";
import { EditContributorDialog } from "./EditContributorDialog";
import { BulkEditContributorDialog } from "./BulkEditContributorDialog";
import { ContributorSelector } from "./ContributorSelector";
import { PlayerInput } from "./PlayerInput";
import { LocationInput } from "./LocationInput";
import { GameSelectorDialog } from "./GameSelectorDialog";
import { LogPlayDialog } from "./LogPlayDialog";
import { HomeClient } from "./HomeClient";
import { UserMenu } from "./UserMenu";
import { NavUser } from "./NavUser";
import { SidebarProvider } from "@/components/ui/sidebar";
import { gameData } from "@/test/factories";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
import { ApiError } from "@/lib/api-client";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", async () => ({
  useRouter: () => router,
  useSearchParams: (await import("@/test/search-params")).useSearchParams,
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    success: vi.fn(),
    loading: vi.fn(() => "progress"),
    dismiss: vi.fn(),
  }),
}));

const list = { id: "l1", name: "Party", slug: "party", description: null };
const alertText = async () => (await screen.findByRole("alert")).textContent;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
});
afterEach(() => vi.unstubAllGlobals());

describe("list dialogs", () => {
  it("Create stays open and shows why", async () => {
    stubFetch({ "POST /api/collections": failure("Name taken", 409) });
    const onOpenChange = vi.fn();
    render(<CreateListDialog open onOpenChange={onOpenChange} />);

    type(screen.getByLabelText("Name"), "Party");
    click("Create");

    expect(await alertText()).toContain("Name taken");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("Edit stays open and shows why", async () => {
    stubFetch({ "PATCH /api/collections/l1": failure("Nope") });
    const onOpenChange = vi.fn();
    render(<EditListDialog open onOpenChange={onOpenChange} list={list} />);

    type(screen.getByLabelText("Name"), "Other");
    click("Save");

    expect(await alertText()).toContain("Nope");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Delete offers a login link when the session expired", async () => {
    stubFetch({ "DELETE /api/collections/l1": failure("Unauthorized", 401) });
    const onOpenChange = vi.fn();
    render(<DeleteListDialog open onOpenChange={onOpenChange} list={list} />);

    click("Delete");

    expect(await alertText()).toContain("session has expired");
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute(
      "href",
      "/login?redirect=%2F"
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Duplicate stays open and shows why", async () => {
    stubFetch({ "POST /api/collections/l1/duplicate": failure("Disk full") });
    const onOpenChange = vi.fn();
    render(<DuplicateListDialog open onOpenChange={onOpenChange} list={list} />);

    click("Duplicate");

    expect(await alertText()).toContain("Disk full");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Share keeps the link when it could not be disabled", async () => {
    stubFetch({ "DELETE /api/collections/l1/share": failure("Still shared") });
    render(<ShareListDialog open onOpenChange={vi.fn()} list={{ ...list, shareToken: "tok" }} />);

    click("Disable Share Link");

    expect(await alertText()).toContain("Still shared");
    expect(screen.getByDisplayValue(/token=tok/)).toBeInTheDocument();
  });
});

describe("contributor and player pickers", () => {
  it.each([
    [
      "EditContributorDialog",
      (onOpenChange: () => void, onSave: () => Promise<void>) => (
        <EditContributorDialog
          open
          onOpenChange={onOpenChange}
          gameName="Azul"
          currentContributor={null}
          onSave={onSave}
        />
      ),
    ],
    [
      "BulkEditContributorDialog",
      (onOpenChange: () => void, onSave: () => Promise<void>) => (
        <BulkEditContributorDialog open onOpenChange={onOpenChange} gameCount={5} onSave={onSave} />
      ),
    ],
  ])("%s stays open and shows why", async (_name, dialog) => {
    const onOpenChange = vi.fn();
    render(dialog(onOpenChange, () => Promise.reject(new ApiError("2 of 5 failed: x", 500))));

    click("Save");

    expect(await alertText()).toContain("2 of 5 failed");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it.each([
    ["ContributorSelector", <ContributorSelector key="c" value={null} onChange={vi.fn()} />],
    ["PlayerInput", <PlayerInput key="p" value="Ana" onChange={vi.fn()} />],
  ])("%s reports a failed search instead of no results", async (_name, element) => {
    const fetchMock = stubFetch({ "GET /api/players": failure("Search down") });
    render(element);
    fireEvent.click(screen.getByRole("combobox"));
    if (_name === "ContributorSelector") {
      type(screen.getByPlaceholderText("Search players..."), "Ana");
    }

    expect(await alertText()).toContain("Search down");
    expect(screen.queryByText("No players found.")).not.toBeInTheDocument();

    fetchMock.mockClear();
    click("Retry");
    expect(fetchMock).toHaveBeenCalledWith("/api/players?search=Ana");
  });

  it("LocationInput reports a failed load instead of no locations", async () => {
    stubFetch({ "GET /api/locations": failure("Locations down") });
    render(<LocationInput value="" onChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("combobox"));

    expect(await alertText()).toContain("Locations down");
    expect(screen.queryByText(/No saved locations yet/)).not.toBeInTheDocument();
  });

  it("GameSelectorDialog reports a failed load and a failed BGG search", async () => {
    stubFetch({
      "GET /api/games": failure("Games down"),
      "GET /api/bgg/search": response({ error: "raw", code: "BGG_RATE_LIMITED" }, 429),
    });
    render(<GameSelectorDialog open onOpenChange={vi.fn()} mode="single" onSelect={vi.fn()} />);

    expect(await alertText()).toContain("Games down");
    expect(screen.queryByText("No games in collection")).not.toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Search BGG" }));
    const search = screen.getByPlaceholderText("Search BoardGameGeek...");
    type(search, "azul");
    fireEvent.keyDown(search, { key: "Enter" });

    expect(await screen.findByText(/limiting requests/)).toBeInTheDocument();
  });
});

describe("LogPlayDialog", () => {
  it.each([
    ["Sam", false],
    [" sAm ", false],
    ["Sám", true],
  ])("offers to create %j as a player next to Sam: %s", async (typed, offered) => {
    stubFetch({
      "GET /api/players": response({
        players: [{ id: "s", displayName: "Sam", firstName: null, lastName: null }],
      }),
    });
    render(<LogPlayDialog open onOpenChange={vi.fn()} gameId="g" gameName="Azul" />);

    fireEvent.click(screen.getByText("Player 1 name"));
    type(screen.getByPlaceholderText("Search players..."), typed);

    expect(await screen.findByRole("option", { name: "Sam" })).toBeInTheDocument();
    expect(!!screen.queryByText(/as tracked player/)).toBe(offered);
    expect(screen.getByText(/as guest/)).toBeInTheDocument();
  });

  it("leaves player creation to the save, so a failure leaves nothing behind", async () => {
    const fetchMock = stubFetch({ "POST /api/plays": failure("No space") });
    const onOpenChange = vi.fn();
    render(<LogPlayDialog open onOpenChange={onOpenChange} gameId="g" gameName="Azul" />);

    fireEvent.click(screen.getByText("Player 1 name"));
    type(screen.getByPlaceholderText("Search players..."), "Ana");
    fireEvent.click(await screen.findByText(/as tracked player/));
    click("Log Play");
    expect(await screen.findByText("No space")).toBeInTheDocument();
    expect(screen.getAllByRole("combobox")[0]).toHaveTextContent("Ana");

    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts.map(([url]) => url)).toEqual(["/api/plays"]);
    expect(JSON.parse(String(posts[0][1]?.body)).players).toEqual([
      { name: "Ana", isWinner: false, track: true },
    ]);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("UserMenu", () => {
  it("says when sign out failed", async () => {
    stubFetch({ "POST /api/auth/logout": failure("No") });
    render(<UserMenu user={{ id: "u", email: "a@b.c", name: "A", role: "user" }} />);

    click(/a/i);
    click(/sign out/i);

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("NavUser", () => {
  it("says when sign out failed", async () => {
    stubFetch({ "POST /api/auth/logout": failure("No") });
    render(
      <SidebarProvider>
        <NavUser user={{ id: "u", email: "a@b.c", name: "Ana", role: "user" }} />
      </SidebarProvider>
    );

    fireEvent.keyDown(screen.getByRole("button", { name: /ana/i }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /(sign|log) ?out/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("LocationInput", () => {
  it("keeps the save dialog open when saving fails", async () => {
    stubFetch({
      "GET /api/locations": response({ locations: [] }),
      "POST /api/locations": failure("Name taken", 409),
    });
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: 1, longitude: 2 } } as GeolocationPosition),
      },
    });
    render(<LocationInput value="" onChange={vi.fn()} />);

    fireEvent.click(screen.getByTitle("Use current location"));
    type(await screen.findByLabelText("Location Name"), "Home");
    click("Save Location");

    expect(await alertText()).toContain("Name taken");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("HomeClient", () => {
  const games = ["Azul", "Brass"].map((name) => gameData({ id: name, name }));
  const renderList = () =>
    render(
      <SidebarProvider defaultOpen={false}>
        <HomeClient
          games={games}
          totalGames={2}
          collectionName="Owner"
          bggUsername={null}
          lastSyncedAt={null}
          currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
          initialViewMode="list"
          selectedCollection={{ ...list, type: "manual", isPrimary: false, bggUsername: null, gameCount: 2 }}
        />
      </SidebarProvider>
    );

  it("confirms a bulk removal and keeps the failed games selected", async () => {
    const fetchMock = stubFetch({ "GET /api/scrape-status": response({ recentJobs: [] }) });
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "DELETE" && String(init.body).includes("Brass")
        ? failure("Locked")
        : response({ recentJobs: [] })
    );
    renderList();
    const removals = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE");

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all games" }));
    fireEvent.keyDown(screen.getByRole("button", { name: /Actions \(2\)/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from List" }));
    expect(removals()).toHaveLength(0);
    click("Remove");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("1 of 2 failed", { description: "Locked" })
    );
    expect(removals()).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Actions \(1\)/ })).toBeInTheDocument();
  });

  it("keeps the thumbnail editor open when saving fails", async () => {
    stubFetch({
      "GET /api/scrape-status": response({ recentJobs: [] }),
      "PATCH /api/games/Azul/preferences": failure("Read only"),
      "GET /api/games/Azul": response({ game: { availableImages: [] } }),
    });
    renderList();

    fireEvent.keyDown(screen.getAllByRole("button", { name: "Open menu" })[0], { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit Images" }));
    click("Save");

    expect(await alertText()).toContain("Read only");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows sync progress, then the typed BGG error in plain words", async () => {
    stubFetch({
      "GET /api/scrape-status": response({ recentJobs: [] }),
      "POST /api/collection/import": response({ error: "raw", code: "BGG_QUEUED" }, 503),
    });
    render(
      <SidebarProvider defaultOpen={false}>
        <HomeClient
          games={games}
          totalGames={2}
          collectionName="Owner"
          bggUsername="me"
          lastSyncedAt={null}
          currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
          selectedCollection={null}
        />
      </SidebarProvider>
    );

    click(/sync/i);

    expect(toast.loading).toHaveBeenCalled();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Sync failed", {
        description: expect.stringContaining("still preparing"),
      })
    );
    expect(toast.success).not.toHaveBeenCalled();
  });
});
