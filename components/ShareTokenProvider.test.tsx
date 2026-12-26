import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ShareTokenProvider, useGameHref } from "./ShareTokenProvider";

function GameLink() {
  return <a href={useGameHref()("42")}>game</a>;
}

describe("useGameHref", () => {
  it("links plainly without a share token", () => {
    render(<GameLink />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/game/42");
  });

  it("carries the visitor's share token", () => {
    render(
      <ShareTokenProvider token="a b">
        <GameLink />
      </ShareTokenProvider>
    );
    expect(screen.getByRole("link")).toHaveAttribute("href", "/game/42?token=a%20b");
  });
});
