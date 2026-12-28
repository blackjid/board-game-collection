import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { GameCard } from "./GameCard";
import type { GameData } from "@/lib/games";
import { gameData } from "@/test/factories";

// Mock next/link
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe("GameCard", () => {
  const mockGame: GameData = gameData({
    id: "123",
    name: "Wingspan",
    yearPublished: 2019,
    image: "https://example.com/wingspan.jpg",
    thumbnail: "https://example.com/thumb.jpg",
    description: "A bird-themed game",
    minPlayers: 1,
    maxPlayers: 5,
    minPlaytime: 40,
    maxPlaytime: 70,
    rating: 8.1,
    minAge: 10,
    categories: ["Card Game", "Animals"],
    mechanics: ["Hand Management"],
    lastScraped: "2024-01-01T00:00:00Z",
  });

  it("should render game name", () => {
    render(<GameCard game={mockGame} />);

    expect(screen.getByText("Wingspan")).toBeInTheDocument();
  });

  it("fades the cover of a previously owned game only, and says so", () => {
    const { rerender } = render(<GameCard game={{ ...mockGame, previouslyOwned: true }} />);
    expect(screen.getByRole("img", { name: "Wingspan" })).toHaveClass("opacity-60");
    expect(screen.getByText("Previously owned")).toBeInTheDocument();

    rerender(<GameCard game={{ ...mockGame, isInPrimaryCollection: false }} />);
    expect(screen.getByRole("img", { name: "Wingspan" })).not.toHaveClass("opacity-60");
    expect(screen.queryByText("Previously owned")).not.toBeInTheDocument();
  });

  it("shows the player tag", () => {
    render(<GameCard game={mockGame} />);

    expect(screen.getByRole("img", { name: "1 to 5 players" })).toBeInTheDocument();
  });

  it("shows one number when min equals max players", () => {
    render(<GameCard game={{ ...mockGame, minPlayers: 2, maxPlayers: 2 }} />);

    expect(screen.getByRole("img", { name: "2 players" })).toHaveTextContent(/^2$/);
  });

  it("should render playtime range", () => {
    render(<GameCard game={mockGame} />);

    expect(screen.getByText("40–70 min")).toBeInTheDocument();
  });

  it("should render single playtime when min equals max", () => {
    render(<GameCard game={{ ...mockGame, minPlaytime: 60, maxPlaytime: 60 }} />);

    expect(screen.getByText("60 min")).toBeInTheDocument();
  });

  it("should render rating", () => {
    render(<GameCard game={mockGame} />);

    expect(screen.getByText("8.1")).toBeInTheDocument();
  });

  it("should link to game detail page", () => {
    render(<GameCard game={mockGame} />);

    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/game/123");
  });

  it("should render game image", () => {
    render(<GameCard game={mockGame} />);

    const images = screen.getAllByRole("img");
    const mainImage = images.find(img => img.getAttribute("alt") === "Wingspan");
    // Next.js Image transforms URLs, so check that src contains the encoded URL
    expect(mainImage?.getAttribute("src")).toContain(encodeURIComponent("https://example.com/wingspan.jpg"));
  });

  it("should prefer selectedThumbnail over image", () => {
    const gameWithSelected: GameData = {
      ...mockGame,
      selectedThumbnail: "https://example.com/selected.jpg",
    };
    render(<GameCard game={gameWithSelected} />);

    const images = screen.getAllByRole("img");
    const mainImage = images.find(img => img.getAttribute("alt") === "Wingspan");
    // Next.js Image transforms URLs, so check that src contains the encoded URL
    expect(mainImage?.getAttribute("src")).toContain(encodeURIComponent("https://example.com/selected.jpg"));
  });

  it("should render fallback when no image", () => {
    const gameWithoutImage: GameData = {
      ...mockGame,
      image: null,
      thumbnail: null,
      selectedThumbnail: null,
    };
    render(<GameCard game={gameWithoutImage} />);

    // Lucide Dice6 icon is rendered as an SVG, and game name is shown as fallback
    expect(screen.getAllByText("Wingspan").length).toBeGreaterThanOrEqual(1);
  });

  it("should not render rating when null", () => {
    const gameWithoutRating: GameData = {
      ...mockGame,
      rating: null,
    };
    render(<GameCard game={gameWithoutRating} />);

    expect(screen.queryByText("8.1")).not.toBeInTheDocument();
  });
});

describe("GameCard expansions", () => {
  const game = gameData({ id: "1", name: "Catan" });

  it("counts the expansions stacked behind the box", () => {
    render(<GameCard game={game} expansions={7} />);

    expect(screen.getByText("+7")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says what an orphaned expansion requires", () => {
    render(<GameCard game={game} requires={["Azul", "Brass"]} />);

    expect(screen.getByText("Requires: Azul, Brass")).toBeInTheDocument();
  });
});

// Test expansion warning display
describe("GameCard expansion warnings", () => {
  const createExpansionGame = (expandsGames: { id: string; name: string; inCollection: boolean }[]): GameData =>
    gameData({
      name: "Test Expansion",
      yearPublished: 2020,
      image: "https://example.com/test.jpg",
      rating: 7.5,
      isExpansion: true,
      lastScraped: "2024-01-01T00:00:00Z",
      expandsGames: expandsGames.map(g => ({ ...g, thumbnail: null })),
    });

  it("should show warning when expansion has no base games in collection", () => {
    const game = createExpansionGame([
      { id: "99", name: "Missing Base Game", inCollection: false },
    ]);
    render(<GameCard game={game} />);

    expect(screen.getByText("Missing base")).toBeInTheDocument();
  });

  it("should NOT show warning when expansion has at least one base game in collection", () => {
    const game = createExpansionGame([
      { id: "1", name: "Catan", inCollection: true },
    ]);
    render(<GameCard game={game} />);

    expect(screen.queryByText("Missing base")).not.toBeInTheDocument();
  });

  it("should NOT show warning when expansion has ANY base game in collection (multi-base)", () => {
    const game = createExpansionGame([
      { id: "1", name: "TTR", inCollection: true },
      { id: "2", name: "TTR Europe", inCollection: false },
    ]);
    render(<GameCard game={game} />);

    // Should NOT show warning because TTR is in collection
    expect(screen.queryByText("Missing base")).not.toBeInTheDocument();
  });

  it("should show warning when expansion has multiple base games but NONE in collection", () => {
    const game = createExpansionGame([
      { id: "1", name: "TTR", inCollection: false },
      { id: "2", name: "TTR Europe", inCollection: false },
    ]);
    render(<GameCard game={game} />);

    expect(screen.getByText("Missing base")).toBeInTheDocument();
  });

  it("should NOT show warning for base games (non-expansions)", () => {
    const baseGame: GameData = gameData({
      name: "Catan",
      yearPublished: 2020,
      image: "https://example.com/test.jpg",
      rating: 7.5,
      lastScraped: "2024-01-01T00:00:00Z",
    });
    render(<GameCard game={baseGame} />);

    expect(screen.queryByText("Missing base")).not.toBeInTheDocument();
  });
});
