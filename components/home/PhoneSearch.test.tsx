import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { NO_FILTERS } from "@/lib/list-view";
import { FilterSummary } from "./Filters";
import { PhoneSearch } from "./PhoneSearch";

const search = (query: string, matches: number) => (
  <PhoneSearch
    query={query}
    matches={matches}
    onQuery={vi.fn()}
    open
    onOpen={vi.fn()}
    onClose={vi.fn()}
    input={createRef()}
    button={createRef()}
  />
);

describe("PhoneSearch", () => {
  it("says in the field how many games it finds", () => {
    const { rerender } = render(search("", 97));
    // There before it says something, or a screen reader misses the first count
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    rerender(search("azul", 1));
    expect(status).toHaveTextContent("1 game");
    rerender(search("catan", 4));
    expect(status).toHaveTextContent("4 games");
    rerender(search("zzz", 0));
    expect(status).toHaveTextContent("No games");
  });
});

describe("FilterSummary on a phone", () => {
  const summary = (filters: object, searching: boolean) =>
    render(
      <FilterSummary
        filters={{ ...NO_FILTERS, ...filters }}
        matches={2}
        total={97}
        unknown={0}
        onChange={vi.fn()}
        onClearAll={vi.fn()}
        searching={searching}
      />
    ).container.firstElementChild;

  it("is not there for a search alone", () => {
    expect(summary({}, true)).toHaveClass("max-md:hidden");
  });

  it("leaves the count to the search field", () => {
    expect(summary({ players: "4" }, true)).not.toHaveClass("max-md:hidden");
    expect(screen.getByRole("status")).toHaveClass("max-md:hidden");
  });

  it("offers to clear all when there is more than one filter", () => {
    summary({ players: "4", time: "quick" }, false);
    expect(screen.getByRole("button", { name: "Clear all" })).not.toHaveClass("max-md:hidden");
  });
});
