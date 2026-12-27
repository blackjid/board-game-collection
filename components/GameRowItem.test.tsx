import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GameRowItem } from "./GameRowItem";
import type { GameData } from "@/lib/games";
import { gameData } from "@/test/factories";

// Mock Next.js components
vi.mock("next/image", () => ({
  default: ({ alt, src }: { alt: string; src: string }) => (
    <img alt={alt} src={src} data-testid="game-image" />
  ),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href} data-testid="game-link">
      {children}
    </a>
  ),
}));

// Create mock game data
const createMockGame = (overrides: Partial<GameData> = {}): GameData =>
  gameData({
    yearPublished: 2020,
    image: "https://example.com/image.jpg",
    thumbnail: "https://example.com/thumb.jpg",
    description: "A test game",
    minPlayers: 2,
    maxPlayers: 4,
    minPlaytime: 30,
    maxPlaytime: 60,
    rating: 7.5,
    minAge: 10,
    categories: ["Strategy"],
    mechanics: ["Dice Rolling"],
    lastScraped: "2024-01-01T00:00:00Z",
    collections: [{ id: "col-1", name: "Primary", type: "bgg_sync" }],
    ...overrides,
  });

describe("GameRowItem", () => {
  describe("rendering", () => {
    it("should render game name", () => {
      render(<GameRowItem game={createMockGame({ name: "Wingspan" })} />);
      expect(screen.getByText("Wingspan")).toBeInTheDocument();
    });

    it("should render year published", () => {
      render(<GameRowItem game={createMockGame({ yearPublished: 2019 })} />);
      expect(screen.getByText("2019")).toBeInTheDocument();
    });

    it("should render the rating", () => {
      render(<GameRowItem game={createMockGame({ rating: 8.5 })} />);
      expect(screen.getByText("8.5")).toBeInTheDocument();
    });

    it("should not render rating when null", () => {
      render(<GameRowItem game={createMockGame({ rating: null })} />);
      expect(screen.getByText("Rating").parentElement).toHaveTextContent(/^Rating –$/);
    });

    it("should mark expansions", () => {
      render(<GameRowItem game={createMockGame({ isExpansion: true })} />);
      expect(screen.getByText("Expansion")).toBeInTheDocument();
    });

    it("should render game image", () => {
      render(<GameRowItem game={createMockGame({ thumbnail: "test.jpg" })} />);
      expect(screen.getByTestId("game-image")).toBeInTheDocument();
    });

    it("should prefer selectedThumbnail over thumbnail", () => {
      render(
        <GameRowItem
          game={createMockGame({
            selectedThumbnail: "selected.jpg",
            thumbnail: "thumb.jpg",
          })}
        />
      );
      const img = screen.getByTestId("game-image");
      expect(img).toHaveAttribute("src", "selected.jpg");
    });
  });

  describe("admin features", () => {
    it("should show checkbox when onSelect provided", () => {
      const onSelect = vi.fn();
      render(
        <GameRowItem
          game={createMockGame()}
          canManage={true}
          onSelect={onSelect}
        />
      );
      expect(screen.getByRole("checkbox")).toBeInTheDocument();
    });

    it("should call onSelect when checkbox clicked", () => {
      const onSelect = vi.fn();
      render(
        <GameRowItem
          game={createMockGame({ id: "123" })}
          canManage={true}
          onSelect={onSelect}
        />
      );

      const checkbox = screen.getByRole("checkbox");
      fireEvent.click(checkbox);
      expect(onSelect).toHaveBeenCalledWith("123");
    });

    it("should show dropdown menu trigger", () => {
      render(<GameRowItem game={createMockGame()} canManage={true} />);
      expect(screen.getByRole("button", { name: /open menu/i })).toBeInTheDocument();
    });
  });

  describe("selection state", () => {
    it("should show checked checkbox when selected", () => {
      render(
        <GameRowItem
          game={createMockGame()}
          canManage={true}
          isSelected={true}
          onSelect={vi.fn()}
        />
      );

      const checkbox = screen.getByRole("checkbox");
      expect(checkbox).toBeChecked();
    });

    it("should show unchecked checkbox when not selected", () => {
      render(
        <GameRowItem
          game={createMockGame()}
          canManage={true}
          isSelected={false}
          onSelect={vi.fn()}
        />
      );

      const checkbox = screen.getByRole("checkbox");
      expect(checkbox).not.toBeChecked();
    });
  });

  describe("non-admin behavior", () => {
    it("should render as link when not admin", () => {
      render(<GameRowItem game={createMockGame({ id: "123" })} />);

      const link = screen.getByTestId("game-link");
      expect(link).toHaveAttribute("href", "/game/123");
    });

    it("should not show dropdown menu when not admin", () => {
      render(<GameRowItem game={createMockGame()} canManage={false} />);
      expect(screen.queryByRole("button", { name: /open menu/i })).not.toBeInTheDocument();
    });
  });

  describe("details", () => {
    it("says when a game has no details yet", () => {
      render(<GameRowItem game={createMockGame({ lastScraped: null })} />);
      expect(screen.getByText("No details yet")).toBeInTheDocument();
    });

    it("shows play history only when it was sent", () => {
      const { rerender } = render(<GameRowItem game={createMockGame()} />);
      expect(screen.queryByText("Never played")).not.toBeInTheDocument();

      rerender(<GameRowItem game={{ ...createMockGame(), playCount: 0, lastPlayed: null }} />);
      expect(screen.getByText("Never played")).toBeInTheDocument();
    });
  });

  it("gives admins a link to the game that does not toggle selection", () => {
    const onSelect = vi.fn();
    render(<GameRowItem game={createMockGame({ id: "123" })} canManage onSelect={onSelect} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/game/123");
    fireEvent.click(link);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
