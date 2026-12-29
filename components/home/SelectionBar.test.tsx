import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SelectionActions, SelectionNotes } from "@/components/home/SelectionBar";
import { MAX_BULK_GAMES } from "@/lib/collection-requests";

describe("SelectionBar", () => {
  it("blocks list changes above the bulk limit and leaves scraping available", async () => {
    const props = {
      count: MAX_BULK_GAMES + 1,
      hidden: 0,
      running: false,
      matches: 3,
      isViewingList: true,
      hasContributors: true,
      locked: false,
      hasManualLists: true,
      onSelectAll: vi.fn(),
      onScrape: vi.fn(),
      onAddToList: vi.fn(),
      onChangeContributor: vi.fn(),
      onRemove: vi.fn(),
      onClear: vi.fn(),
    };
    render(
      <>
        <SelectionActions {...props} />
        <SelectionNotes {...props} />
      </>
    );

    expect(screen.getByRole("status")).toHaveTextContent("At most 1000 games at a time");
    expect(screen.getByRole("button", { name: "Add to list" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove from list" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Refresh details" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "More selection actions" }));
    expect(await screen.findByRole("menuitem", { name: "Change contributor" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });
});
