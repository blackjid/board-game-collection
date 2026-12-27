import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { pickOption } from "@/test/pick-option";
import { stubBrowser } from "@/test/http";
import { PlayFilter, usePlayFilters, type PlayPageFilters } from "./PlayFilter";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const options = {
  games: [{ id: "g", name: "Azul" }],
  players: [{ id: "p", name: "Ann" }],
};

function Filter({ filters }: { filters: PlayPageFilters }) {
  return <PlayFilter {...usePlayFilters(filters)} options={options} />;
}

/** Open a select and choose from it */
function choose(field: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name: field }));
  pickOption(screen.getByRole("option", { name: option }));
}

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
  window.history.replaceState(null, "", "/plays?view=timeline");
});
afterEach(() => vi.unstubAllGlobals());

describe("PlayFilter", () => {
  it("keeps the first choice when a second is made before the server answers", () => {
    render(<Filter filters={{}} />);
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));

    choose("Game", "Azul");
    choose("Player", "Ann");

    expect(replace).toHaveBeenLastCalledWith("/plays?view=timeline&game=g&player=p", {
      scroll: false,
    });
  });

  it("clears both and follows what the server sends", () => {
    const { rerender } = render(<Filter filters={{ gameId: "g", playerId: "p" }} />);
    fireEvent.click(screen.getByRole("button", { name: /^Filter\s*2\s*active$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(replace).toHaveBeenLastCalledWith("/plays?view=timeline", { scroll: false });
    // The answer, then Back to the filtered page
    rerender(<Filter filters={{}} />);
    rerender(<Filter filters={{ gameId: "g" }} />);
    expect(screen.getByRole("button", { name: /^Filter\s*1\s*active$/ })).toBeInTheDocument();
  });
});
