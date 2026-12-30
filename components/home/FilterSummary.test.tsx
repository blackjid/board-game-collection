import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { NO_FILTERS } from "@/lib/list-view";
import { FilterSummary } from "./Filters";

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

  it("shows no count, a screen reader hears it from the header", () => {
    expect(summary({ players: "4" })).not.toHaveClass("max-md:hidden");
    expect(screen.getByRole("status")).toHaveClass("max-md:hidden");
  });

  it("offers to clear all when there is more than one filter", () => {
    summary({ players: "4", time: "quick" });
    expect(screen.getByRole("button", { name: "Clear all" })).not.toHaveClass("max-md:hidden");
  });
});
