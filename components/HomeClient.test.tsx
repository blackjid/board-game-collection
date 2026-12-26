import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { HomeClient } from "./HomeClient";
import { ShareTokenProvider } from "./ShareTokenProvider";
import type { GameData } from "@/lib/games";
import { SidebarProvider } from "@/components/ui/sidebar";
import { gameData } from "@/test/factories";
import { toListGame } from "@/lib/game-data";

// Mock next/link
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

// Mock next/navigation
vi.mock("next/navigation", () => ({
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

// Mock scrollIntoView for Radix UI Select (not available in JSDOM)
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

      // shadcn Select uses Radix UI - click to open, then click option
      const sortTrigger = screen.getByRole("combobox");
      fireEvent.click(sortTrigger);

      // Wait for dropdown to open and find the option
      const yearOption = await screen.findByRole("option", { name: "Year" });
      fireEvent.click(yearOption);

      const gameNames = screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent);
      expect(gameNames).toEqual(["Wingspan", "Azul", "Catan"]); // 2019, 2017, 1995
    });

    it("should sort by rating when selected (highest first)", async () => {
      renderWithSidebar(<HomeClient {...defaultProps} />);

      // shadcn Select uses Radix UI - click to open, then click option
      const sortTrigger = screen.getByRole("combobox");
      fireEvent.click(sortTrigger);

      // Wait for dropdown to open and find the option
      const ratingOption = await screen.findByRole("option", { name: "Rating" });
      fireEvent.click(ratingOption);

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
    fireEvent.keyDown(buttons[buttons.length - 1], { key: "Enter" });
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
    fireEvent.keyDown(screen.getByRole("button", { name: "Open menu" }), {
      key: "Enter",
    });
  const deletes = () =>
    mockFetch.mock.calls.filter(([, init]) => init?.method === "DELETE");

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
    expect(deletes()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    // The request follows the confirm promise
    await waitFor(() =>
      expect(deletes()).toEqual([
        ["/api/collections/l1/games", expect.objectContaining({ method: "DELETE" })],
      ])
    );
  });

  it("offers no removal on the home page", () => {
    renderWithSidebar(view(false));
    openRowMenu();
    expect(
      screen.queryByRole("menuitem", { name: /hide from|remove from/i })
    ).not.toBeInTheDocument();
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

    fireEvent.keyDown(screen.getByRole("button", { name: "Open menu" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit Images" }));

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog.querySelectorAll("img")).toHaveLength(1));
  });
});
