import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import { HomeClient } from "./HomeClient";
import { ShareTokenProvider } from "./ShareTokenProvider";
import type { GameData } from "@/lib/games";
import { SidebarProvider } from "@/components/ui/sidebar";
import { gameData } from "@/test/factories";
import { toListGame } from "@/lib/game-data";
import { visit } from "@/test/search-params";

// Mock next/link
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

// Mock next/navigation
vi.mock("next/navigation", async () => ({
  useSearchParams: (await import("@/test/search-params")).useSearchParams,
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));

// Mock fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Mock window.print
const mockPrint = vi.fn();
Object.defineProperty(window, "print", { value: mockPrint });

// Mock scrollIntoView for Select (not available in JSDOM)
Element.prototype.scrollIntoView = vi.fn();

// Mock window.matchMedia (not available in JSDOM, needed for use-mobile hook)
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// The view lives in the URL: start every test from a clean one
beforeEach(() => visit("/"));

// Helper to render with SidebarProvider
function renderWithSidebar(ui: React.ReactElement) {
  return render(
    <SidebarProvider defaultOpen={false}>
      {ui}
    </SidebarProvider>
  );
}

describe("HomeClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
  });

  const createMockGame = (overrides: Partial<GameData> = {}): GameData =>
    gameData({
      yearPublished: 2020,
      image: "https://example.com/test.jpg",
      description: "A test game",
      minPlayers: 2,
      maxPlayers: 4,
      minPlaytime: 30,
      maxPlaytime: 60,
      rating: 7.5,
      minAge: 10,
      lastScraped: "2024-01-01T00:00:00Z",
      ...overrides,
    });

  const mockGames: GameData[] = [
    createMockGame({ id: "1", name: "Wingspan", yearPublished: 2019, rating: 8.1 }),
    createMockGame({ id: "2", name: "Catan", yearPublished: 1995, rating: 7.2 }),
    createMockGame({ id: "3", name: "Azul", yearPublished: 2017, rating: 7.8 }),
  ];

  const mockAdminUser = {
    id: "user-1",
    name: "Admin User",
    email: "admin@example.com",
    role: "admin",
  };

  const defaultProps = {
    games: mockGames,
    totalGames: 3,
    collectionName: "Test Collection",
    currentUser: null,
    selectedCollection: null,
  };

  describe("rendering", () => {
    it("should render collection name", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} collectionName="My Board Games" />
      );

      // The page is headed "Games"; the collection is named in print
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("My Board Games Collection");
    });

    it("should render fallback collection name", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} collectionName={null} />
      );

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Board Game Collection");
    });

    it("should render total games count", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} totalGames={42} />
      );

      expect(screen.getByText("42")).toBeInTheDocument();
    });

    it("should render all game cards in grid view", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      expect(screen.getByText("Wingspan")).toBeInTheDocument();
      expect(screen.getByText("Catan")).toBeInTheDocument();
      expect(screen.getByText("Azul")).toBeInTheDocument();
    });

    it("should render Pick a Game link", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      const pickLinks = screen.getAllByRole("link").filter(
        link => link.getAttribute("href") === "/pick"
      );
      expect(pickLinks.length).toBeGreaterThan(0);
    });
  });

  describe("empty state / onboarding", () => {
    const empty = (currentUser: typeof mockAdminUser | null, primaryId: string | null) =>
      renderWithSidebar(
        <HomeClient
          {...defaultProps}
          games={[]}
          totalGames={0}
          currentUser={currentUser}
          primaryId={primaryId}
        />
      );

    it("asks visitors to sign in", () => {
      empty(null, null);
      expect(screen.getByText("No games yet")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
      expect(screen.queryByRole("link", { name: /Import/ })).not.toBeInTheDocument();
    });

    it("lets an admin add games or import them", async () => {
      empty(mockAdminUser, "main");
      expect(screen.getByRole("link", { name: "Import from BoardGameGeek" })).toHaveAttribute(
        "href",
        "/settings?section=boardgamegeek"
      );
      // In the header and here
      fireEvent.click(screen.getAllByRole("button", { name: "Add games" })[1]);
      expect(await screen.findByLabelText("Search BoardGameGeek")).toBeInTheDocument();
    });

    it("offers a manager no import: settings are closed to them", () => {
      empty({ ...mockAdminUser, role: "manager" }, "main");
      expect(screen.getAllByRole("button", { name: "Add games" })).toHaveLength(2);
      expect(screen.queryByRole("link", { name: /Import/ })).not.toBeInTheDocument();
    });
  });

  describe("search functionality", () => {
    it("should filter games by search query", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText("Search games...");
      fireEvent.change(searchInput, { target: { value: "wing" } });

      expect(screen.getByText("Wingspan")).toBeInTheDocument();
      expect(screen.queryByText("Catan")).not.toBeInTheDocument();
      expect(screen.queryByText("Azul")).not.toBeInTheDocument();
    });

    it("should show no results message when search has no matches", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText("Search games...");
      fireEvent.change(searchInput, { target: { value: "xyz" } });

      expect(screen.getByText("No games found")).toBeInTheDocument();
      expect(screen.getByText(/No games match "xyz"/)).toBeInTheDocument();
    });

    it("should clear search when clear button clicked", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText("Search games...");
      fireEvent.change(searchInput, { target: { value: "wing" } });

      // Click clear button (X icon button next to search input)
      const clearButton = screen.getByRole("button", { name: /clear search/i });
      fireEvent.click(clearButton);

      expect(screen.getByText("Wingspan")).toBeInTheDocument();
      expect(screen.getByText("Catan")).toBeInTheDocument();
      expect(screen.getByText("Azul")).toBeInTheDocument();
    });
  });

  describe("sorting", () => {
    it("should sort by name by default (A-Z)", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      const gameNames = screen.getAllByRole("heading", { level: 2 }).map(h => h.textContent);
      expect(gameNames).toEqual(["Azul", "Catan", "Wingspan"]);
    });

    it("should sort by year when selected (newest first)", async () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /^Sort by/ }));
      fireEvent.click(await screen.findByRole("menuitemradio", { name: "Year" }));

      const gameNames = screen.getAllByRole("heading", { level: 2 }).map(h => h.textContent);
      expect(gameNames).toEqual(["Wingspan", "Azul", "Catan"]); // 2019, 2017, 1995
    });

    it("should sort by rating when selected (highest first)", async () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: /^Sort by/ }));
      fireEvent.click(await screen.findByRole("menuitemradio", { name: "Rating" }));

      const gameNames = screen.getAllByRole("heading", { level: 2 }).map(h => h.textContent);
      expect(gameNames).toEqual(["Wingspan", "Azul", "Catan"]); // 8.1, 7.8, 7.2
    });
  });

  describe("view mode toggle", () => {
    it("should start in grid view", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      // Grid view shows game cards, check for the grid class
      const container = screen.getByRole("main");
      expect(container.querySelector(".grid")).toBeTruthy();
    });

    it("should switch to list view when list button clicked", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      const buttons = screen.getAllByRole("button");
      const listButton = buttons.find(b => b.getAttribute("title") === "List view");

      if (listButton) {
        fireEvent.click(listButton);
      }

      // In list view, we should have divide-y layout instead of grid
      const container = screen.getByRole("main");
      expect(container.querySelector(".divide-y")).toBeTruthy();
    });
  });

  describe("print functionality", () => {
    it("should call window.print when print button clicked", async () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: "More actions" }));
      fireEvent.click(await screen.findByRole("menuitem", { name: "Print collection" }));

      expect(mockPrint).toHaveBeenCalled();
    });
  });

  describe("table view", () => {
    it("should switch to table view when table button clicked", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      const buttons = screen.getAllByRole("button");
      const tableButton = buttons.find(b => b.getAttribute("title") === "Table view");

      if (tableButton) {
        fireEvent.click(tableButton);
      }

      // In table view, we should see table elements
      const container = screen.getByRole("main");
      expect(container.querySelector("table")).toBeTruthy();
    });
  });

  describe("card menu", () => {
    const view = (role: string | null) => (
      <HomeClient
        games={[toListGame(createMockGame({ id: "1", name: "Catan" }))]}
        totalGames={1}
        collectionName="Mine"
        selectedCollection={null}
        currentUser={role ? { id: "u", name: null, email: "u@example.test", role } : null}
      />
    );

    it("gives admins a menu outside the card's link, and on right-click", async () => {
      renderWithSidebar(view("admin"));
      const kebab = screen.getByRole("button", { name: "Open menu" });
      expect(kebab.closest("a")).toBeNull();

      fireEvent.contextMenu(screen.getByRole("link", { name: /Catan/ }));
      expect(await screen.findByRole("menuitem", { name: "Refresh details" })).toBeInTheDocument();
    });

    it.each([null, "user"])("gives %s none", (role) => {
      renderWithSidebar(view(role));
      expect(screen.queryByRole("button", { name: "Open menu" })).not.toBeInTheDocument();
      fireEvent.contextMenu(screen.getByRole("link", { name: /Catan/ }));
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  describe("larger covers", () => {
    const openSort = () => fireEvent.click(screen.getByRole("button", { name: /^Sort by/ }));

    it("is offered in the sort menu of the shelf view", async () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);
      openSort();

      const larger = await screen.findByRole("menuitemcheckbox", { name: "Larger covers" });
      expect(larger).not.toBeChecked();
      fireEvent.click(larger);
      expect(document.cookie).toContain("bgc_cardSize=4");
    });
  });

  describe("initial preferences", () => {
    it("should use provided initial view mode", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} initialViewMode="table" />
      );

      // Table view should show table element
      const container = screen.getByRole("main");
      expect(container.querySelector("table")).toBeTruthy();
    });

    it("keeps large covers for whoever had few cards to a row", async () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} initialCardSize={4} />
      );

      fireEvent.click(screen.getByRole("button", { name: /^Sort by/ }));
      expect(await screen.findByRole("menuitemcheckbox", { name: "Larger covers" })).toBeChecked();
    });
  });
});

describe("HomeClient list dialogs", () => {
  it("shows the share link for the list being viewed", async () => {
    // The admin view reads the scrape queue on mount
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ recentJobs: [] }) });
    renderWithSidebar(
      <HomeClient
        games={[]}
        totalGames={0}
        collectionName="Owner"
        currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
        selectedCollection={{
          id: "l1",
          name: "Party",
          slug: "party",
          description: null,
          type: "manual",
          isPrimary: false,
          isPublic: true,
          gameCount: 0,
        }}
      />
    );

    const header = screen.getByRole("banner");
    const buttons = within(header).getAllByRole("button");
    fireEvent.click(buttons[buttons.length - 1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: /share list/i }));

    expect(screen.getByDisplayValue(/\/lists\/party$/)).toBeInTheDocument();
  });
});

describe("HomeClient remove from list", () => {
  const game = {
    id: "1",
    name: "Azul",
    collections: [{ id: "main", name: "Main", type: "bgg_sync" }],
    categories: [],
    mechanics: [],
    designers: [],
    expandsGames: [],
    availableImages: [],
  } as unknown as GameData;

  const view = (isList: boolean) => (
    <HomeClient
      games={[game]}
      totalGames={1}
      collectionName="Owner"
      currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
      initialViewMode="list"
      selectedCollection={
        isList
          ? {
              id: "l1",
              name: "Party",
              slug: "party",
              description: null,
              type: "manual",
              isPrimary: false,
              gameCount: 1,
            }
          : null
      }
    />
  );

  const openRowMenu = () =>
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
  const removals = () =>
    mockFetch.mock.calls.filter(([url]) => url === "/api/collections/l1/games/bulk");

  beforeEach(() => {
    vi.clearAllMocks();
    // The admin view reads the scrape queue on mount
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ recentJobs: [] }) });
  });

  it("asks for confirmation before removing from a manual list", async () => {
    renderWithSidebar(view(true));
    openRowMenu();
    expect(screen.queryByText("Hide from Collection")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from list" }));
    expect(removals()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    // The request follows the confirm promise
    await waitFor(() => expect(removals()).toHaveLength(1));
    expect(JSON.parse(String(removals()[0][1].body))).toEqual({
      action: "remove",
      games: [{ gameId: "1" }],
    });
  });

  it("removes at once on the home page", async () => {
    renderWithSidebar(view(false));
    openRowMenu();
    expect(screen.queryByRole("menuitem", { name: "Remove from list" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from collection" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/games/1/ownership",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ owned: false }) })
      )
    );
  });
});

describe("HomeClient for a collection manager", () => {
  const view = (role: string) => (
    <HomeClient
      games={[]}
      previousGames={[]}
      totalGames={0}
      collectionName="Ours"
      primaryId={role === "user" ? null : "main"}
      currentUser={{ id: "u", name: "A", email: "a@b.c", role }}
      selectedCollection={null}
    />
  );
  const found = { id: "42", name: "Azul", yearPublished: 2017, thumbnail: null, isExpansion: false };

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url.startsWith("/api/bgg/search")
          ? { results: [{ ...found, isInMainCollection: false }] }
          : { recentJobs: [] },
    }));
  });

  it("adds games from BoardGameGeek to the collection", async () => {
    renderWithSidebar(view("manager"));
    fireEvent.click(screen.getAllByRole("button", { name: "Add games" })[0]);

    // Straight to the search: the collection is what is being added to
    const search = await screen.findByLabelText("Search BoardGameGeek");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "azul" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.click(await screen.findByText("Azul"));
    fireEvent.click(screen.getByRole("button", { name: /^Add/ }));

    await waitFor(() => {
      const call = mockFetch.mock.calls.find(([url]) => url === "/api/collections/main/games/bulk");
      expect(JSON.parse(call![1].body)).toMatchObject({
        action: "add",
        games: [{ gameId: "42", name: "Azul" }],
      });
    });
  });

  it("offers a plain user no way to add", () => {
    renderWithSidebar(view("user"));
    expect(screen.queryByRole("button", { name: "Add games" })).not.toBeInTheDocument();
  });
});

describe("HomeClient shared view", () => {
  it("offers the picker, carrying the share token", () => {
    renderWithSidebar(
      <ShareTokenProvider token="tok">
        <HomeClient
          games={[toListGame(gameData({ id: "1", name: "Azul" }))]}
          totalGames={1}
          collectionName="Party"
          currentUser={null}
          isSharedView
          selectedCollection={{
            id: "l1",
            name: "Party",
            slug: "party",
            description: null,
            type: "manual",
            isPrimary: false,
            gameCount: 1,
          }}
        />
      </ShareTokenProvider>
    );

    expect(screen.getByRole("link", { name: /pick a game/i })).toHaveAttribute(
      "href",
      "/pick/lists/party?token=tok"
    );
  });
});

describe("HomeClient image editor", () => {
  it("fetches the images the list does not carry", async () => {
    mockFetch.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url === "/api/games/1"
          ? { game: { availableImages: ["https://cf.geekdo-images.com/alt.jpg"] } }
          : { recentJobs: [] },
    }));
    renderWithSidebar(
      <HomeClient
        games={[toListGame(gameData({ id: "1", name: "Azul", lastScraped: "2024-01-01" }))]}
        totalGames={1}
        collectionName="Owner"
        currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
        selectedCollection={null}
        initialViewMode="list"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Change cover" }));

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog.querySelectorAll("img")).toHaveLength(1));
  });
});

describe("HomeClient filters", () => {
  const games = [
    toListGame(gameData({ id: "1", name: "Azul", minPlayers: 2, maxPlayers: 4, designers: ["Kiesling"] })),
    toListGame(gameData({ id: "2", name: "Codenames", minPlayers: 4, maxPlayers: 8 })),
    toListGame(gameData({ id: "3", name: "Mystery" })),
  ];
  const view = (role: string | null) => (
    <HomeClient
      games={games}
      totalGames={3}
      collectionName="Owner"
      currentUser={role ? { id: "u", name: "A", email: "a@b.c", role } : null}
      selectedCollection={null}
    />
  );
  const shown = () => screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  const openFilters = () => fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  const choose = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ recentJobs: [] }) });
  });

  it("starts from the URL, shows what is active and clears it", () => {
    visit("/?players=2");
    renderWithSidebar(view(null));

    expect(shown()).toEqual(["Azul"]);
    // One for phones, one for wider windows
    for (const status of screen.getAllByRole("status")) expect(status).toHaveTextContent("1 of 3 games");
    expect(screen.getByText(/1 game left out: no data/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove filter Players: 2" }));
    expect(shown()).toEqual(["Azul", "Codenames", "Mystery"]);
    expect(window.location.search).toBe("");
  });

  it("writes filters to the URL, keeping the share token, without a request", () => {
    visit("/?token=tok");
    renderWithSidebar(view(null));

    openFilters();
    choose("Designer", "Kiesling");

    expect(window.location.search).toBe("?token=tok&designer=Kiesling");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("searches at once and puts it in the URL after a pause", async () => {
    renderWithSidebar(view(null));

    fireEvent.change(screen.getByPlaceholderText("Search games..."), { target: { value: "code" } });

    expect(shown()).toEqual(["Codenames"]);
    expect(window.location.search).toBe("");
    await waitFor(() => expect(window.location.search).toBe("?q=code"));
  });

  it("can be narrowed to what is lent out", () => {
    renderWithSidebar(
      <HomeClient
        games={[{ ...games[0], lentTo: "Robin" }, games[1]]}
        totalGames={2}
        collectionName="Owner"
        currentUser={{ id: "u", name: "A", email: "a@b.c", role: "user" }}
        selectedCollection={null}
      />
    );

    openFilters();
    fireEvent.click(screen.getByRole("checkbox", { name: "Lent out" }));

    expect(window.location.search).toBe("?lent=1");
    expect(screen.getByRole("checkbox", { name: "Lent out" })).toBeChecked();
    expect(screen.queryByText("Codenames")).not.toBeInTheDocument();
  });

  it("offers a way out when nothing matches", () => {
    visit("/?players=1");
    renderWithSidebar(view(null));

    expect(screen.getByText("No games found")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(shown()).toHaveLength(3);
  });

  it.each([
    [null, 0],
    ["user", 1],
  ])("offers the never-played filter to %s", (role, count) => {
    visit("/?played=never");
    renderWithSidebar(view(role));

    openFilters();
    expect(screen.queryAllByLabelText("Never played")).toHaveLength(count);
  });

  it("leaves selected games hidden by a filter alone, and says so", async () => {
    renderWithSidebar(view("admin"));
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Select all \d+ games?$/ }));
    expect(screen.getByRole("heading", { name: /^3 selected/ })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Search games..."), { target: { value: "azul" } });

    expect(screen.getByRole("heading", { name: /^1 selected/ })).toBeInTheDocument();
    expect(screen.getByText(/2 more selected but hidden by filters/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh details" }));
    await waitFor(() =>
      expect(screen.getByText("2 selected, hidden by filters")).toBeInTheDocument()
    );
    expect(mockFetch.mock.calls.filter(([url]) => String(url).endsWith("/scrape"))).toEqual([
      ["/api/games/1/scrape", expect.anything()],
    ]);
  });
});

describe("HomeClient search and navigation", () => {
  afterEach(() => vi.useRealTimers());

  it("writes a pending search on a click, before the navigation, and only once", () => {
    vi.useFakeTimers();
    const replace = vi.spyOn(window.history, "replaceState");
    renderWithSidebar(
      <HomeClient
        games={[toListGame(gameData({ id: "1", name: "Azul" }))]}
        totalGames={1}
        collectionName="Owner"
        currentUser={null}
        selectedCollection={null}
      />
    );
    fireEvent.change(screen.getByPlaceholderText("Search games..."), { target: { value: "az" } });
    const link = screen.getByRole("link", { name: /Azul/ });
    // What the link's own handler, run after the capture phase, finds in the URL
    let seen = "";
    link.addEventListener("click", () => (seen = window.location.search));

    // Enter on a focused link reaches the page as this same click
    fireEvent.click(link);

    expect(seen).toBe("?q=az");
    act(() => vi.advanceTimersByTime(1000));
    expect(replace).toHaveBeenCalledTimes(1);
    replace.mockRestore();
  });
});

describe("HomeClient bulk actions under a filter", () => {
  const games = ["Azul", "Brass", "Cascadia"].map((name, i) =>
    toListGame(gameData({ id: name, name, minPlayers: 2, maxPlayers: i === 2 ? 6 : 4 }))
  );
  const view = (listed = games) => (
    <SidebarProvider defaultOpen={false}>
      <HomeClient
        games={listed}
        totalGames={listed.length}
        collectionName="Owner"
        currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
        selectedCollection={{
          id: "l1",
          name: "Party",
          slug: "party",
          description: null,
          type: "manual",
          isPrimary: false,
          gameCount: listed.length,
        }}
      />
    </SidebarProvider>
  );

  /** Select all three, then filter down to Azul and Brass (not for 5 players) */
  const selectAllThenFilter = async () => {
    await selectAll();
    fireEvent.change(screen.getByPlaceholderText("Search games..."), { target: { value: "a" } });
    fireEvent.change(screen.getByPlaceholderText("Search games..."), { target: { value: "az" } });
  };
  /** A button of the selection header, or an entry of its "..." */
  const action = async (name: string) => {
    const button = screen.queryByRole("button", { name });
    if (button) return fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "More selection actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name }));
  };
  const selectAll = async () => {
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Select all \d+ games?$/ }));
  };
  const sent = () =>
    mockFetch.mock.calls
      .filter(([, init]) => init?.method === "POST")
      .map(([url, init]) => [url, JSON.parse(String(init.body))]);

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url === "/api/collections"
          ? { collections: [{ id: "l2", name: "Other", type: "manual", gameCount: 0 }] }
          : { recentJobs: [], players: [{ id: "p1", displayName: "Zoe" }] },
    }));
  });

  it("removes only what is on screen, and says how many", async () => {
    render(view());
    await selectAllThenFilter();

    await action("Remove from list");
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent('1 game will be removed from "Party"');
    expect(dialog).toHaveTextContent("Selected games hidden by filters (2) stay.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(screen.getByText("2 selected, hidden by filters")).toBeInTheDocument()
    );
    expect(sent()).toEqual([
      ["/api/collections/l1/games/bulk", { action: "remove", games: [{ gameId: "Azul" }] }],
    ]);
  });

  it("changes the contributor of what is on screen only", async () => {
    render(view());
    await selectAllThenFilter();

    await action("Change contributor");
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("for 1 selected game.");
    fireEvent.click(within(dialog).getByRole("button", { name: /save|update|apply/i }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toEqual([
      "/api/collections/l1/games/bulk",
      { action: "contributor", games: [{ gameId: "Azul" }], contributorId: null },
    ]);
  });

  it("adds to another list what is on screen only", async () => {
    render(view());
    await selectAllThenFilter();

    await action("Add to list");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Add 1 game to a list");
    fireEvent.click(within(dialog).getByRole("button", { name: /Other/ }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toEqual([
      "/api/collections/l2/games/bulk",
      { action: "add", games: [{ gameId: "Azul" }] },
    ]);
  });

  it("does not count games that have left the list as hidden", async () => {
    const { rerender } = render(view());
    await selectAll();

    rerender(view(games.slice(0, 2)));

    expect(screen.getByRole("heading", { name: /^2 selected/ })).toBeInTheDocument();
    expect(screen.queryByText(/hidden by filters/)).not.toBeInTheDocument();
  });

  // ============================================================================
  // Previously owned
  // ============================================================================

  describe("previously owned", () => {
    const previous = [
      { ...gameData({ id: "9", name: "Sold Game" }), previouslyOwned: true },
    ];
    const home = (currentUser: object | null = null) =>
      renderWithSidebar(
        <HomeClient
          games={[toListGame(gameData({ id: "1", name: "Wingspan" }))]}
          previousGames={previous.map(toListGame)}
          totalGames={1}
          collectionName="Mine"
          currentUser={currentUser as never}
          selectedCollection={null}
        />
      );

    it("hides them until the filter is on, then lists only them, with a badge", () => {
      home();
      expect(screen.queryByText("Sold Game")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /filters/i }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Previously owned" }));
      fireEvent.click(screen.getByRole("button", { name: "Show 1 game" }));

      expect(screen.getByRole("heading", { name: "Sold Game" })).toBeInTheDocument();
      expect(screen.queryByText("Wingspan")).not.toBeInTheDocument();
      expect(screen.getAllByText("Previously owned").length).toBeGreaterThan(1);
      expect(window.location.search).toBe("?owned=previous");
    });

    it("keeps the controls when nothing is owned any more", () => {
      renderWithSidebar(
        <HomeClient
          games={[]}
          previousGames={previous.map(toListGame)}
          totalGames={0}
          collectionName="Mine"
          currentUser={null}
          selectedCollection={null}
        />
      );

      expect(screen.getByText("No games owned now")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /filters/i })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Show previously owned" }));
      expect(screen.getByRole("heading", { name: "Sold Game" })).toBeInTheDocument();
    });

    it.each(["list", "table"])("badges them in the %s view", (mode) => {
      visit("/?owned=previous");
      home();
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`${mode} view`, "i") }));

      // The chip above the list, and the badge on the game
      expect(screen.getAllByText("Previously owned")).toHaveLength(2);
    });
  });
});

describe("HomeClient grouped shelf", () => {
  const admin = { id: "u", name: "A", email: "a@b.c", role: "admin" };
  const games = [
    toListGame(gameData({ id: "base", name: "Catan" })),
    toListGame(
      gameData({
        id: "exp",
        name: "Seafarers",
        isExpansion: true,
        expandsGames: [{ id: "base", name: "Catan", thumbnail: null, inCollection: true }],
      })
    ),
  ];

  const folded = () =>
    screen.getByRole("heading", { name: "Seafarers" }).closest(".group\\/card")!.parentElement!;
  const badge = (name = "1 expansion of Catan") => screen.getByRole("button", { name });
  const show = (url: string, currentUser: typeof admin | null = null) => {
    visit(url);
    renderWithSidebar(
      <HomeClient games={games} totalGames={2} collectionName="O" currentUser={currentUser} selectedCollection={null} />
    );
  };

  it("folds expansions under their base game until the +n is pressed", () => {
    show("/");
    expect(folded()).toHaveClass("hidden", "print:block");

    fireEvent.click(badge());
    expect(folded()).not.toHaveClass("hidden");
  });

  it("shows every game on its own with group=0", () => {
    show("/?group=0");
    expect(folded()).not.toHaveClass("hidden");
  });

  it("stands an expansion alone when only it matches, and unfolds when both do", () => {
    show("/?q=seafarers");
    expect(folded()).not.toHaveClass("hidden");
    expect(screen.queryByRole("heading", { name: "Catan" })).not.toBeInTheDocument();
  });

  it("unfolds a base game that matches along with its expansion", () => {
    show("/?q=a");
    expect(folded()).not.toHaveClass("hidden");
    fireEvent.click(badge());
    expect(folded()).toHaveClass("hidden");
  });

  it("says on the folded +n that an expansion under it is selected", () => {
    show("/", admin);
    fireEvent.click(badge());
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Seafarers" }));
    fireEvent.click(badge("1 expansion of Catan, 1 selected"));
    expect(folded()).toHaveClass("hidden");
    expect(badge("1 expansion of Catan, 1 selected")).toHaveTextContent("+1 · 1 selected");
  });
});

describe("HomeClient on a locked list", () => {
  const show = (isLocked: boolean, games = [toListGame(gameData({ id: "1", name: "Azul" }))]) =>
    render(
      <SidebarProvider defaultOpen={false}>
        <HomeClient
          games={games}
          totalGames={games.length}
          collectionName="Owner"
          currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
          selectedCollection={{
            id: "l1", name: "Party", slug: "party", description: null, type: "manual",
            isPrimary: false, isLocked, gameCount: games.length,
          }}
        />
      </SidebarProvider>
    );
  const menu = async (button: string) => {
    fireEvent.click(screen.getByRole("button", { name: button }));
    await screen.findAllByRole("menuitem");
    return screen.getAllByRole("menuitem").map((item) => item.textContent);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url === "/api/collections"
          ? {
              collections: [
                { id: "l1", name: "Party", type: "manual", gameCount: 1, isLocked: true },
                { id: "l2", name: "Other", type: "manual", gameCount: 0 },
              ],
            }
          : { recentJobs: [] },
    }));
  });

  it("offers no way to add or remove games, and one step to unlock", async () => {
    show(true);
    expect(screen.getByRole("img", { name: "Locked" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add games" })).not.toBeInTheDocument();

    const items = await menu("More actions");
    expect(items).not.toContain("Add games");
    expect(screen.getByRole("menuitem", { name: /Delete list/ })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Unlock list" }));
    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/collections/l1",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ isLocked: false }) })
      )
    );
  });

  it("selects games without offering to remove them", async () => {
    show(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Azul" }));
    expect(screen.queryByRole("button", { name: "Remove from list" })).not.toBeInTheDocument();
    expect(await menu("More selection actions")).toContain("Change contributor");
  });

  it("cannot be chosen in Add to list", async () => {
    show(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Azul" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to list" }));
    expect(screen.getByRole("button", { name: /Party/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Other/ })).toBeEnabled();
  });

  it("says so when it is empty", () => {
    show(true, []);
    expect(screen.getByText("It is locked. Unlock it to add games.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add games" })).not.toBeInTheDocument();
  });

  it("offers to lock an open list", async () => {
    show(false);
    expect(screen.queryByRole("img", { name: "Locked" })).not.toBeInTheDocument();
    expect(await menu("More actions")).toContain("Lock list");
  });
});

describe("HomeClient and wishlists", () => {
  const azul = toListGame(gameData({ id: "1", name: "Azul" }));
  const show = (wishlist: boolean) =>
    render(
      <SidebarProvider defaultOpen={false}>
        <HomeClient
          games={[wishlist ? azul : { ...azul, collections: [{ id: "main", name: "Main", type: "manual" }] }]}
          totalGames={1}
          collectionName="Owner"
          currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
          selectedCollection={
            wishlist
              ? {
                  id: "w1", name: "Gifts", slug: "gifts", description: null, type: "manual",
                  isPrimary: false, isWishlist: true, gameCount: 1,
                }
              : null
          }
        />
      </SidebarProvider>
    );

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url === "/api/collections"
          ? {
              collections: [
                { id: "w1", name: "Gifts", type: "manual", gameCount: 1, isWishlist: true },
                { id: "w2", name: "Maybe", type: "manual", gameCount: 0, isWishlist: true },
                { id: "l2", name: "Other", type: "manual", gameCount: 0 },
              ],
            }
          : { recentJobs: [] },
    }));
  });

  it("has nothing to pick, bring or duplicate on a wishlist", async () => {
    show(true);
    expect(screen.queryByRole("link", { name: "Pick a game" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Edit list" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Duplicate list" })).not.toBeInTheDocument();
  });

  it("offers wishlists for games not owned only", async () => {
    const { unmount } = show(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Azul" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to list" }));
    expect(screen.getByRole("button", { name: /Maybe/ })).toBeInTheDocument();
    unmount();

    show(false);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Azul" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to list" }));
    expect(screen.getByRole("button", { name: /Other/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Maybe/ })).not.toBeInTheDocument();
  });
});
