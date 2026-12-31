import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PlayerName } from "./PlayerName";

const row = { id: "r", name: "Sam", isWinner: false, score: null, team: null };

describe("PlayerName", () => {
  it("marks tracked players with a piece and a link", () => {
    const { container } = render(<PlayerName player={{ ...row, playerId: "p", color: 1 }} />);
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sam" })).toHaveAttribute("href", "/players/p");
  });

  it("leaves guests plain, and says it to screen readers", () => {
    const { container } = render(<PlayerName player={row} />);
    expect(container.querySelector("svg")).toBeNull();
    expect(container).toHaveTextContent("Sam (guest)");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers to track a guest", () => {
    const onTrackGuest = vi.fn();
    render(<PlayerName player={row} onTrackGuest={onTrackGuest} />);
    fireEvent.click(screen.getByRole("button", { name: "Track Sam" }));
    expect(onTrackGuest).toHaveBeenCalledWith("Sam");
  });
});
