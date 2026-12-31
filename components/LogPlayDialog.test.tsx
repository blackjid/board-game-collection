import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { LogPlayDialog } from "./LogPlayDialog";
import { addPlayer } from "@/test/add-player";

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

describe("LogPlayDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render dialog with form fields", () => {
    render(
      <LogPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        gameId="game1"
        gameName="Test Game"
      />
    );

    expect(screen.getByRole("dialog", { name: "Log play" })).toHaveAccessibleDescription("Test Game");
    expect(screen.getByRole("heading", { name: "Who played?" })).toBeInTheDocument();
    expect(screen.getByLabelText("Date")).toBeInTheDocument();
    expect(screen.getByLabelText("Place")).toBeInTheDocument();
    expect(screen.getByLabelText("Minutes")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toBeInTheDocument();
  });

  it("should submit play with valid data", async () => {
    const mockFetch = vi.mocked(global.fetch);
    mockFetch.mockImplementation(async (url) =>
      Response.json(url === "/api/plays" ? { play: { id: "play1" } } : {})
    );

    const onOpenChange = vi.fn();
    const onPlayLogged = vi.fn();

    render(
      <LogPlayDialog
        open={true}
        onOpenChange={onOpenChange}
        gameId="game1"
        gameName="Test Game"
        onPlayLogged={onPlayLogged}
      />
    );

    // Fill in player name
    addPlayer("Alice");

    // Fill in location
    const locationInput = screen.getByLabelText("Place");
    fireEvent.change(locationInput, { target: { value: "Home" } });

    // Submit
    const submitButton = screen.getByRole("button", { name: /log play/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/plays",
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: expect.stringContaining("Alice"),
        })
      );
    });

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(onPlayLogged).toHaveBeenCalled();
    });
  });

  it("should disable submit while nobody is chosen", () => {
    render(
      <LogPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        gameId="game1"
        gameName="Test Game"
      />
    );

    const submitButton = screen.getByRole("button", { name: /log play/i });
    expect(submitButton).toBeDisabled();
  });

  it("should toggle winner status", () => {
    render(
      <LogPlayDialog
        open={true}
        onOpenChange={vi.fn()}
        gameId="game1"
        gameName="Test Game"
      />
    );

    addPlayer("Alice");
    const winnerButton = screen.getByRole("button", { name: "Alice won" });
    expect(winnerButton).not.toHaveAttribute("aria-pressed", "true");

    fireEvent.click(winnerButton);
    expect(winnerButton).toHaveAttribute("aria-pressed", "true");
  });


  it("should not save without a date", async () => {
    render(<LogPlayDialog open={true} onOpenChange={vi.fn()} gameId="game1" gameName="Test Game" />);

    addPlayer("Ann");
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /log play/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Please choose a date");
    // Only the prefill was asked for: nothing was saved
    expect(vi.mocked(global.fetch).mock.calls.map(([url]) => url)).not.toContain("/api/plays");
  });
});
