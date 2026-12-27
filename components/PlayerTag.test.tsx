import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlayerTag } from "./PlayerTag";

describe("PlayerTag", () => {
  it("says its counts in words", () => {
    render(
      <PlayerTag
        game={{ minPlayers: 2, maxPlayers: 7, playerCounts: { best: ["4", "5"], recommended: [] } }}
      />
    );
    expect(screen.getByRole("img", { name: "2 to 7 players, best with 4 to 5" })).toHaveTextContent(
      "24–57"
    );
  });

  it("renders nothing when nothing is known", () => {
    const { container } = render(<PlayerTag game={{ minPlayers: null, maxPlayers: null }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
