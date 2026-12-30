import { createRef } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { NO_FILTERS } from "@/lib/list-view";
import { FilterSummary } from "./Filters";
import { PhoneSearch } from "./PhoneSearch";

const search = (query: string, count: string) => (
  <PhoneSearch
    query={query}
    count={count}
    onQuery={vi.fn()}
    open
    onOpen={vi.fn()}
    onClose={vi.fn()}
    input={createRef()}
    button={createRef()}
  />
);

describe("PhoneSearch", () => {
  it("leaves the count to the header, unless the keyboard pushed that away", () => {
    const viewport = Object.assign(new EventTarget(), { scale: 1, height: 500, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    render(search("azul", "1 of 97"));
    expect(screen.queryByText("1 of 97")).not.toBeInTheDocument();
    viewport.offsetTop = 200;
    act(() => void viewport.dispatchEvent(new Event("scroll")));
    expect(screen.getByText("1 of 97")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("FilterSummary on a phone", () => {
  const summary = (filters: object) =>
    render(
      <FilterSummary
        filters={{ ...NO_FILTERS, ...filters }}
        matches={2}
        total={97}
        unknown={0}
        onChange={vi.fn()}
        onClearAll={vi.fn()}
      />
    ).container.firstElementChild;

  it("is not there for a search alone", () => {
    expect(summary({})).toHaveClass("max-md:hidden");
  });

  it("leaves the count to the header", () => {
    expect(summary({ players: "4" })).not.toHaveClass("max-md:hidden");
    expect(screen.getByRole("status")).toHaveClass("max-md:hidden");
  });

  it("offers to clear all when there is more than one filter", () => {
    summary({ players: "4", time: "quick" });
    expect(screen.getByRole("button", { name: "Clear all" })).not.toHaveClass("max-md:hidden");
  });
});
