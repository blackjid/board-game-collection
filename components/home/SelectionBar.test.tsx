import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SelectionBar } from "@/components/home/SelectionBar";
import { MAX_BULK_GAMES } from "@/lib/collection-requests";

describe("SelectionBar", () => {
  it("blocks list changes above the bulk limit and leaves scraping available", async () => {
    render(
      <SelectionBar
        count={MAX_BULK_GAMES + 1}
        hidden={0}
        running={false}
        isViewingList
        hasManualLists
        onScrape={vi.fn()}
        onAddToList={vi.fn()}
        onChangeContributor={vi.fn()}
        onRemove={vi.fn()}
        onClear={vi.fn()}
      />
    );

    expect(screen.getByRole("status")).toHaveTextContent("At most 1000 games at a time");
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions (1001)" }), { key: "Enter" });

    expect(await screen.findByRole("menuitem", { name: "Add to List" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: "Remove from List" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: "Change Contributor" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: "Scrape Selected" })).not.toHaveAttribute("aria-disabled");
  });
});
