import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GameSelectorDialog, type SelectedGame } from "@/components/GameSelectorDialog";

// The bulk route database test covers the real 1000-game limit.
vi.mock("@/lib/collection-requests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/collection-requests")>()),
  MAX_BULK_GAMES: 2,
  BULK_GAME_LIMIT_MESSAGE: "At most 2 games at a time",
}));

it("blocks confirmation above the bulk limit until the selection fits", () => {
  const initialSelected: SelectedGame[] = ["Azul", "Brass", "Cascadia"].map((name, index) => ({
    id: String(index),
    name,
    yearPublished: null,
    thumbnail: null,
    isExpansion: false,
    isFromBgg: false,
  }));
  const onSelect = vi.fn();
  render(
    <GameSelectorDialog
      open
      mode="multi"
      collectionGames={[]}
      initialSelected={initialSelected}
      onOpenChange={vi.fn()}
      onSelect={onSelect}
    />
  );

  expect(screen.getByRole("status")).toHaveTextContent("At most 2 games at a time");
  const blocked = screen.getByRole("button", { name: "Add 3 Games" });
  expect(blocked).toBeDisabled();
  fireEvent.click(blocked);
  expect(onSelect).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Remove Cascadia" }));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Add 2 Games" }));
  expect(onSelect).toHaveBeenCalledWith(initialSelected.slice(0, 2));
});
