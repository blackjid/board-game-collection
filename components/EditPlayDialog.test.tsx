import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { EditPlayDialog } from "./EditPlayDialog";
import { addPlayer } from "@/test/add-player";
import type { GamePlayData } from "@/types/play";

// Mock next/navigation
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

// Mock LocationInput component to simplify testing
vi.mock("./LocationInput", () => ({
  LocationInput: ({
    value,
    onChange,
  }: {
    value: string;
    savedLocationId?: string | null;
    onChange: (locationName: string, savedLocationId?: string | null) => void;
    className?: string;
  }) => (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value, null)}
      placeholder="Select or enter location..."
      data-testid="location-input"
      aria-label="Place"
    />
  ),
}));

// Mock fetch
global.fetch = vi.fn();

const mockPlay: GamePlayData = {
  id: "play1",
  gameId: "game1",
  loggedById: "user1",
  playedAt: new Date("2026-01-03T12:00:00Z"),
  location: "Home",
  savedLocationId: null,
  duration: 60,
  notes: "Great game!",
  outcome: null,
  game: {
    id: "game1",
    name: "Test Game",
    thumbnail: null,
  },
  loggedBy: {
    id: "user1",
    name: "Test User",
  },
  players: [
    { id: "p1", name: "Alice", isWinner: true, score: null, team: null },
    { id: "p2", name: "Bob", isWinner: false, score: null, team: null },
  ],
  expansionsUsed: [],
};

/** The chips of those who played */
const chosen = () =>
  within(screen.getByRole("region", { name: "Who played?" }))
    .getAllByRole("button", { pressed: true })
    .map((chip) => chip.textContent);

describe("EditPlayDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render dialog with pre-populated form fields", () => {
    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={mockPlay}
      />
    );

    expect(screen.getByRole("dialog", { name: "Edit play" })).toHaveAccessibleDescription("Test Game");
    expect(screen.getByLabelText("Date")).toBeInTheDocument();
    expect(screen.getByLabelText("Place")).toBeInTheDocument();
    expect(screen.getByLabelText("Minutes")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toBeInTheDocument();
  });

  it("should pre-populate players from play data", () => {
    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={mockPlay}
      />
    );

    expect(chosen()).toEqual(["Alice Guest", "Bob Guest"]);
  });

  it("should pre-populate location from play data", () => {
    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={mockPlay}
      />
    );

    const locationInput = screen.getByLabelText("Place");
    expect(locationInput).toHaveValue("Home");
  });

  it("should pre-populate duration from play data", () => {
    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={mockPlay}
      />
    );

    const durationInput = screen.getByLabelText("Minutes");
    expect(durationInput).toHaveValue(60);
  });

  it("should pre-populate notes from play data", () => {
    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={mockPlay}
      />
    );

    const notesInput = screen.getByLabelText("Notes");
    expect(notesInput).toHaveValue("Great game!");
  });

  it("should add new players", () => {
    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={mockPlay}
      />
    );

    addPlayer("Cat");

    expect(chosen()).toEqual(["Alice Guest", "Bob Guest", "Cat Guest"]);
  });

  it("should remove a player who is pressed again", () => {
    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={mockPlay}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Bob Guest" }));

    expect(chosen()).toEqual(["Alice Guest"]);
  });

  it("should submit updated play with valid data", async () => {
    const mockFetch = vi.mocked(global.fetch);
    // Players from existing plays without playerId are treated as guests,
    // so no player creation calls are made. Only the update play call happens.
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ play: { id: "play1" } }),
    } as Response);

    const onOpenChange = vi.fn();
    const onPlayUpdated = vi.fn();

    render(
      <EditPlayDialog
        open={true}
        onOpenChange={onOpenChange}
        play={mockPlay}
        onPlayUpdated={onPlayUpdated}
      />
    );

    // Change location
    const locationInput = screen.getByLabelText("Place");
    fireEvent.change(locationInput, { target: { value: "Game Store" } });

    // Submit
    const submitButton = screen.getByRole("button", { name: /save changes/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/plays/play1",
        expect.objectContaining({
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: expect.stringContaining("Game Store"),
        })
      );
    });

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(onPlayUpdated).toHaveBeenCalled();
    });
  });

  it("should disable submit when no players have names", () => {
    const emptyPlayersPlay: GamePlayData = {
      ...mockPlay,
      players: [{ id: "p1", name: "", isWinner: false, score: null, team: null }],
    };

    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={emptyPlayersPlay}
      />
    );

    const submitButton = screen.getByRole("button", { name: /save changes/i });
    expect(submitButton).toBeDisabled();
  });

  it("should show winner status for pre-populated players", () => {
    render(
      <EditPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        play={mockPlay}
      />
    );

    expect(screen.getByRole("button", { name: "Alice won" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Bob won" })).toHaveAttribute("aria-pressed", "false");
  });

  it("should handle API errors gracefully", async () => {
    const mockFetch = vi.mocked(global.fetch);
    // Players from existing plays without playerId are treated as guests,
    // so no player creation calls are made. Only the update play call happens.
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: "Update failed" }),
    } as Response);

    const onOpenChange = vi.fn();

    render(
      <EditPlayDialog
        open={true}
        onOpenChange={onOpenChange}
        play={mockPlay}
      />
    );

    const submitButton = screen.getByRole("button", { name: /save changes/i });
    fireEvent.click(submitButton);

    expect(await screen.findByRole("alert")).toHaveTextContent("Update failed");
    // The dialog stays open
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("should not save without a date", async () => {
    render(<EditPlayDialog open={true} onOpenChange={vi.fn()} play={mockPlay} />);

    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Please choose a date");
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
