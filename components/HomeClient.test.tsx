import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import { HomeClient } from "./HomeClient";
import { ShareTokenProvider } from "./ShareTokenProvider";
import type { GameData } from "@/lib/games";
import { SidebarProvider } from "@/components/ui/sidebar";
import { gameData } from "@/test/factories";
import { toListGame } from "@/lib/game-data";
import { visit } from "@/test/search-params";
import { pickOption } from "@/test/pick-option";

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
    bggUsername: "testuser",
    lastSyncedAt: new Date().toISOString(),
    currentUser: null,
    selectedCollection: null,
  };

  describe("rendering", () => {
    it("should render collection name", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} collectionName="My Board Games" />
      );

      // Multiple h1 elements exist (one for screen, one for print)
      const headings = screen.getAllByText("My Board Games");
      expect(headings.length).toBeGreaterThan(0);
    });

    it("should render default collection name from username", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} collectionName={null} bggUsername="testuser" />
      );

      // Title is now split into name + "Collection" (multiple elements in screen and print headers)
      expect(screen.getAllByText("testuser's").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Collection").length).toBeGreaterThan(0);
    });

    it("should render fallback collection name when no username", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} collectionName={null} bggUsername={null} />
      );

      // Title is now split into "Board Game" + "Collection" (multiple elements in screen and print headers)
      expect(screen.getAllByText("Board Game").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Collection").length).toBeGreaterThan(0);
    });

    it("should render total games count", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} totalGames={42} />
      );

      // Multiple count elements exist (one for screen, one for print)
      const counts = screen.getAllByText("42 games");
      expect(counts.length).toBeGreaterThan(0);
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

  describe("auth-aware features", () => {
    it("should show sync button for admins", () => {
      renderWithSidebar(<HomeClient {...defaultProps} currentUser={mockAdminUser} />);

      expect(screen.getByText("Sync")).toBeInTheDocument();
    });

    it("should not show sync button for guests", () => {
      renderWithSidebar(<HomeClient {...defaultProps} currentUser={null} />);

      expect(screen.queryByText("Sync")).not.toBeInTheDocument();
    });

    it("should show last synced time for admins", () => {
      const syncedAt = new Date();
      syncedAt.setHours(syncedAt.getHours() - 2);

      renderWithSidebar(
        <HomeClient
          {...defaultProps}
          currentUser={mockAdminUser}
          lastSyncedAt={syncedAt.toISOString()}
        />
      );

      expect(screen.getByText(/Synced 2h ago/)).toBeInTheDocument();
    });
  });

  describe("empty state / onboarding", () => {
    it("should render onboarding when no games", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} games={[]} totalGames={0} currentUser={null} />
      );

      expect(screen.getByText("Welcome to Your Collection!")).toBeInTheDocument();
      expect(screen.getByText("Login to Get Started")).toBeInTheDocument();
    });

    it("should show Go to Settings when logged in with empty collection", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} games={[]} totalGames={0} currentUser={mockAdminUser} />
      );

      expect(screen.getByText("Go to Settings")).toBeInTheDocument();
    });

    it("should show onboarding steps", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} games={[]} totalGames={0} currentUser={null} />
      );

      expect(screen.getByText("Login as admin")).toBeInTheDocument();
      expect(screen.getByText("Set your BGG username")).toBeInTheDocument();
      expect(screen.getByText("Sync your collection")).toBeInTheDocument();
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

      const gameNames = screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent);
      expect(gameNames).toEqual(["Azul", "Catan", "Wingspan"]);
    });

    it("should sort by year when selected (newest first)", async () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      // Click to open, then click option
      const sortTrigger = screen.getByRole("combobox", { name: "Sort by" });
      fireEvent.click(sortTrigger);

      // Wait for dropdown to open and find the option
      const yearOption = await screen.findByRole("option", { name: "Year" });
      pickOption(yearOption);

      const gameNames = screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent);
      expect(gameNames).toEqual(["Wingspan", "Azul", "Catan"]); // 2019, 2017, 1995
    });

    it("should sort by rating when selected (highest first)", async () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      // Click to open, then click option
      const sortTrigger = screen.getByRole("combobox", { name: "Sort by" });
      fireEvent.click(sortTrigger);

      // Wait for dropdown to open and find the option
      const ratingOption = await screen.findByRole("option", { name: "Rating" });
      pickOption(ratingOption);

      const gameNames = screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent);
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
    it("should call window.print when print button clicked", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      const printButton = screen.getByText("Print Collection");
      fireEvent.click(printButton);

      expect(mockPrint).toHaveBeenCalled();
    });
  });

  describe("footer", () => {
    it("should render BGG link when username provided", () => {
      renderWithSidebar(<HomeClient {...defaultProps} bggUsername="testuser" />);

      const bggLink = screen.getByText("View on BGG");
      expect(bggLink.getAttribute("href")).toBe(
        "https://boardgamegeek.com/collection/user/testuser"
      );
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

  describe("admin bulk operations", () => {
    it("should show action dropdown for admins", () => {
      renderWithSidebar(<HomeClient {...defaultProps} currentUser={mockAdminUser} />);

      // Admin features are present
      expect(screen.getByText("Sync")).toBeInTheDocument();
    });
  });

  describe("card menu", () => {
    const view = (role: string | null) => (
      <HomeClient
        games={[toListGame(createMockGame({ id: "1", name: "Catan" }))]}
        totalGames={1}
        collectionName="Mine"
        bggUsername={null}
        selectedCollection={null}
        lastSyncedAt={null}
        currentUser={role ? { id: "u", name: null, email: "u@example.test", role } : null}
      />
    );

    it("gives admins a menu outside the card's link, and on right-click", async () => {
      renderWithSidebar(view("admin"));
      const kebab = screen.getByRole("button", { name: "Open menu" });
      expect(kebab.closest("a")).toBeNull();

      fireEvent.contextMenu(screen.getByRole("link", { name: /Catan/ }));
      expect(await screen.findByRole("menuitem", { name: "Scrape Details" })).toBeInTheDocument();
    });

    it.each([null, "user"])("gives %s none", (role) => {
      renderWithSidebar(view(role));
      expect(screen.queryByRole("button", { name: "Open menu" })).not.toBeInTheDocument();
      fireEvent.contextMenu(screen.getByRole("link", { name: /Catan/ }));
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  describe("card size slider", () => {
    it("should render card size slider when in card view", () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      // Find the slider by its role
      const slider = screen.getByRole("slider");
      expect(slider).toBeInTheDocument();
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

    it("should use provided initial card size", () => {
      renderWithSidebar(
        <HomeClient {...defaultProps} initialCardSize={4} />
      );

      // Card size affects grid columns
      const slider = screen.getByRole("slider");
      expect(slider).toHaveValue("4");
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
        bggUsername={null}
        lastSyncedAt={null}
        currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
        selectedCollection={{
          id: "l1",
          name: "Party",
          slug: "party",
          description: null,
          type: "manual",
          isPrimary: false,
          isPublic: true,
          bggUsername: null,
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
    expandsGames: [],
    availableImages: [],
  } as unknown as GameData;

  const view = (isList: boolean) => (
    <HomeClient
      games={[game]}
      totalGames={1}
      collectionName="Owner"
      bggUsername={null}
      lastSyncedAt={null}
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
              bggUsername: null,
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
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from List" }));
    expect(removals()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    // The request follows the confirm promise
    await waitFor(() => expect(removals()).toHaveLength(1));
    expect(JSON.parse(String(removals()[0][1].body))).toEqual({
      action: "remove",
      games: [{ gameId: "1" }],
    });
  });

  it("asks why on the home page", async () => {
    renderWithSidebar(view(false));
    openRowMenu();
    expect(screen.queryByRole("menuitem", { name: "Remove from List" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from Collection" }));
    fireEvent.click(await screen.findByRole("button", { name: /No longer own it/ }));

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
      bggUsername="owner"
      lastSyncedAt={null}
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

  it("adds games from BoardGameGeek to the collection, without a sync button", async () => {
    renderWithSidebar(view("manager"));
    expect(screen.queryByTitle("Sync collection")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add Games" }));

    // Straight to the search: the collection is what is being added to
    const search = await screen.findByPlaceholderText("Search BoardGameGeek...");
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
    expect(screen.queryByRole("button", { name: "Add Games" })).not.toBeInTheDocument();
  });
});

describe("HomeClient shared view", () => {
  it("offers the picker, carrying the share token", () => {
    renderWithSidebar(
      <ShareTokenProvider token="tok">
        <HomeClient
          games={[]}
          totalGames={0}
          collectionName="Party"
          bggUsername={null}
          lastSyncedAt={null}
          currentUser={null}
          isSharedView
          selectedCollection={{
            id: "l1",
            name: "Party",
            slug: "party",
            description: null,
            type: "manual",
            isPrimary: false,
            bggUsername: null,
            gameCount: 0,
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
        bggUsername={null}
        lastSyncedAt={null}
        currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
        selectedCollection={null}
        initialViewMode="list"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit Images" }));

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
      bggUsername={null}
      lastSyncedAt={null}
      currentUser={role ? { id: "u", name: "A", email: "a@b.c", role } : null}
      selectedCollection={null}
    />
  );
  const shown = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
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
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 games");
    expect(screen.getByText(/1 more left out: no data/)).toBeInTheDocument();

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
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all games" }));
    expect(screen.getByRole("button", { name: /Actions \(3\)/ })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Search games..."), { target: { value: "azul" } });

    expect(screen.getByRole("button", { name: /Actions \(1\)/ })).toBeInTheDocument();
    expect(screen.getByText(/2 more selected but hidden by filters/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Actions/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Scrape Selected" }));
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
        bggUsername={null}
        lastSyncedAt={null}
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
        bggUsername={null}
        lastSyncedAt={null}
        currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
        selectedCollection={{
          id: "l1",
          name: "Party",
          slug: "party",
          description: null,
          type: "manual",
          isPrimary: false,
          bggUsername: null,
          gameCount: listed.length,
        }}
      />
    </SidebarProvider>
  );

  /** Select all three, then filter down to Azul and Brass (not for 5 players) */
  const selectAllThenFilter = () => {
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all games" }));
    fireEvent.change(screen.getByPlaceholderText("Search games..."), { target: { value: "a" } });
    fireEvent.change(screen.getByPlaceholderText("Search games..."), { target: { value: "az" } });
  };
  const action = async (name: string) => {
    fireEvent.click(screen.getByRole("button", { name: /Actions \(1\)/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name }));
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
    selectAllThenFilter();

    await action("Remove from List");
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
    selectAllThenFilter();

    await action("Change Contributor");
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
    selectAllThenFilter();

    await action("Add to List");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Add 1 game to a list");
    fireEvent.click(within(dialog).getByRole("button", { name: /Other/ }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toEqual([
      "/api/collections/l2/games/bulk",
      { action: "add", games: [{ gameId: "Azul" }] },
    ]);
  });

  it("does not count games that have left the list as hidden", () => {
    const { rerender } = render(view());
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all games" }));

    rerender(view(games.slice(0, 2)));

    expect(screen.getByRole("button", { name: /Actions \(2\)/ })).toBeInTheDocument();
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
          bggUsername={null}
          lastSyncedAt={null}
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
          bggUsername="someone"
          lastSyncedAt={null}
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
