import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AddGamesToListDialog } from "./AddGamesToListDialog";
import { GameSelectorDialog, type SelectedGame } from "@/components/GameSelectorDialog";
import { MAX_BULK_GAMES } from "@/lib/collection-requests";

// Mock next/navigation
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

// Mock next/image
vi.mock("next/image", () => ({
  default: ({ alt, src }: { alt: string; src: string }) => (
    <img alt={alt} src={src} data-testid="game-image" />
  ),
}));

// Mock fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe("AddGamesToListDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ games: [] }),
    });
  });

  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    listId: "list-1",
    listName: "My List",
    existingGameIds: new Set<string>(),
  };

  describe("rendering", () => {
    it("should render dialog when open", async () => {
      render(<AddGamesToListDialog {...defaultProps} />);

      expect(screen.getByText('Add Games to "My List"')).toBeInTheDocument();
      expect(screen.getByText("Select games from your collection or search BoardGameGeek.")).toBeInTheDocument();
    });

    it("should not render when closed", () => {
      render(<AddGamesToListDialog {...defaultProps} open={false} />);

      expect(screen.queryByText('Add Games to "My List"')).not.toBeInTheDocument();
    });

    it("should show tab navigation", async () => {
      render(<AddGamesToListDialog {...defaultProps} />);

      expect(screen.getByRole("tab", { name: "From Collection" })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Search BGG" })).toBeInTheDocument();
    });
  });

  describe("collection tab", () => {
    it("should fetch games when dialog opens", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          games: [
            { id: "1", name: "Game 1", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 2020 },
          ],
        }),
      });

      render(<AddGamesToListDialog {...defaultProps} />);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith("/api/games?active=true");
      });
    });

    it("should show loading state", async () => {
      // Delay the fetch response
      mockFetch.mockImplementationOnce(
        () => new Promise((resolve) => setTimeout(() => resolve({
          ok: true,
          json: async () => ({ games: [] }),
        }), 100))
      );

      render(<AddGamesToListDialog {...defaultProps} />);

      // Check for loading indicator (Loader2 component shows as an SVG with animate-spin)
      // We just check the dialog is rendered and fetch was called
      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalled();
      });
    });

    it("should show games from collection", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          games: [
            { id: "1", name: "Wingspan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 2019 },
            { id: "2", name: "Catan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 1995 },
          ],
        }),
      });

      render(<AddGamesToListDialog {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText("Wingspan")).toBeInTheDocument();
        expect(screen.getByText("Catan")).toBeInTheDocument();
      });
    });

    it("should filter collection games", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          games: [
            { id: "1", name: "Wingspan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 2019 },
            { id: "2", name: "Catan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 1995 },
          ],
        }),
      });

      render(<AddGamesToListDialog {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText("Wingspan")).toBeInTheDocument();
      });

      const filterInput = screen.getByPlaceholderText("Filter collection...");
      fireEvent.change(filterInput, { target: { value: "wing" } });

      expect(screen.getByText("Wingspan")).toBeInTheDocument();
      expect(screen.queryByText("Catan")).not.toBeInTheDocument();
    });

    it("should mark games already in list", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          games: [
            { id: "1", name: "Wingspan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 2019 },
            { id: "2", name: "Catan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 1995 },
          ],
        }),
      });

      render(
        <AddGamesToListDialog
          {...defaultProps}
          existingGameIds={new Set(["1"])}
        />
      );

      await waitFor(() => {
        expect(screen.getByText("Wingspan")).toBeInTheDocument();
      });

      // Game 1 (Wingspan) should be disabled since it's already in list
      const wingspanButton = screen.getByRole("button", { name: /Wingspan/ });
      expect(wingspanButton).toHaveAttribute("aria-disabled", "true");
    });

    it("should show available count", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          games: [
            { id: "1", name: "Wingspan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 2019 },
            { id: "2", name: "Catan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 1995 },
          ],
        }),
      });

      render(<AddGamesToListDialog {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText("2 games available")).toBeInTheDocument();
      });
    });

    it("should show empty state when no games", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ games: [] }),
      });

      render(<AddGamesToListDialog {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText("No games in collection")).toBeInTheDocument();
      });
    });

    it("should select games on click", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          games: [
            { id: "1", name: "Wingspan", thumbnail: null, image: null, selectedThumbnail: null, isExpansion: false, yearPublished: 2019 },
          ],
        }),
      });

      render(<AddGamesToListDialog {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText("Wingspan")).toBeInTheDocument();
      });

      const gameButton = screen.getByRole("button", { name: /Wingspan/ });
      fireEvent.click(gameButton);

      expect(screen.getByText("1 game selected")).toBeInTheDocument();
    });

  });

  describe("cancel button", () => {
    it("should close dialog on Cancel click", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ games: [] }),
      });

      const onOpenChange = vi.fn();
      render(
        <AddGamesToListDialog {...defaultProps} onOpenChange={onOpenChange} />
      );

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

});

describe("AddGamesToListDialog selection", () => {
  const owned = { id: "1", name: "Wingspan", isExpansion: false, yearPublished: 2019 };
  const bgg = (id: string, name: string) => ({
    id,
    name,
    yearPublished: 2000,
    thumbnail: null,
    isInMainCollection: false,
    isExpansion: false,
  });
  let fails = false;

  const posts = () => mockFetch.mock.calls.filter(([, init]) => init?.method === "POST");
  const added = () =>
    posts().map(([url, init]) => [
      url,
      JSON.parse(init.body).games.map((g: { gameId: string }) => g.gameId),
    ]);

  beforeEach(() => {
    vi.clearAllMocks();
    fails = false;
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/bgg/search")) {
        const results = url.endsWith("azul") ? [bgg("10", "Azul")] : [bgg("20", "Brass")];
        return { ok: true, json: async () => ({ results }) };
      }
      if (init?.method === "POST") {
        return { ok: !fails, json: async () => (fails ? { error: "boom" } : { count: 2 }) };
      }
      return { ok: true, json: async () => ({ games: [owned] }) };
    });
  });

  const props = {
    open: true,
    onOpenChange: vi.fn(),
    listId: "list-1",
    listName: "My List",
    existingGameIds: new Set<string>(),
  };

  const searchAndTick = async (query: string, name: string) => {
    fireEvent.change(screen.getByPlaceholderText("Search BoardGameGeek..."), {
      target: { value: query },
    });
    fireEvent.keyDown(screen.getByPlaceholderText("Search BoardGameGeek..."), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }));
  };

  const pickTwoFromTwoSearches = async () => {
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Search BGG" }), { button: 0 });
    await searchAndTick("azul", "Azul");
    await searchAndTick("brass", "Brass");
  };

  it("keeps picks from earlier searches and writes nothing until confirm", async () => {
    render(<AddGamesToListDialog {...props} />);
    await pickTwoFromTwoSearches();

    const chosen = screen.getByRole("list", { name: "Selected games" });
    expect(chosen).toHaveTextContent("Azul");
    expect(chosen).toHaveTextContent("Brass");
    expect(posts()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Add 2 Games" }));
    await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
    expect(added()).toEqual([["/api/collections/list-1/games/bulk", ["10", "20"]]]);
  });

  it("keeps every pick when adding fails, for a retry", async () => {
    fails = true;
    render(<AddGamesToListDialog {...props} />);
    await pickTwoFromTwoSearches();
    fireEvent.click(screen.getByRole("button", { name: "Add 2 Games" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
    expect(props.onOpenChange).not.toHaveBeenCalled();

    fails = false;
    mockFetch.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Add 2 Games" }));

    await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
    expect(added()).toEqual([["/api/collections/list-1/games/bulk", ["10", "20"]]]);
  });

  it("cannot be closed while adding", async () => {
    render(<AddGamesToListDialog {...props} />);
    await pickTwoFromTwoSearches();
    mockFetch.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Add 2 Games" }));

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(props.onOpenChange).not.toHaveBeenCalled();
  });

  it("blocks confirmation above the bulk limit until the selection fits", () => {
    const initialSelected: SelectedGame[] = Array.from({ length: MAX_BULK_GAMES + 1 }, (_, i) => ({
      id: String(i),
      name: `Game ${i}`,
      yearPublished: null,
      thumbnail: null,
      isExpansion: false,
      isFromBgg: false,
    }));
    const onSelect = vi.fn();
    render(
      <GameSelectorDialog
        open
        mode="multi"
        collectionGames={[]}
        initialSelected={initialSelected}
        onOpenChange={vi.fn()}
        onSelect={onSelect}
      />
    );

    expect(screen.getByRole("status")).toHaveTextContent("At most 1000 games at a time");
    expect(screen.getByRole("button", { name: "Add 1001 Games" })).toBeDisabled();
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remove Game 1000" }));
    fireEvent.click(screen.getByRole("button", { name: "Add 1000 Games" }));
    expect(onSelect).toHaveBeenCalledWith(initialSelected.slice(0, MAX_BULK_GAMES));
  });
});
