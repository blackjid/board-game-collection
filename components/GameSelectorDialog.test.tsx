import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GameSelectorDialog, type SelectedGame } from "@/components/GameSelectorDialog";

afterEach(() => vi.unstubAllGlobals());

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
  const blocked = screen.getByRole("button", { name: "Add 3 games" });
  expect(blocked).toBeDisabled();
  fireEvent.click(blocked);
  expect(onSelect).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Remove Cascadia" }));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Add 2 games" }));
  expect(onSelect).toHaveBeenCalledWith(initialSelected.slice(0, 2));
});

// ============================================================================
// Searching BoardGameGeek
// ============================================================================

const found = (id: string, name: string, designers: string[] = []) => ({
  id, name, designers, yearPublished: 2014, thumbnail: null, isInMainCollection: false, isExpansion: false,
});
/** Answers each request by hand, in any order */
function manualApi() {
  const requests: { url: string; answer: (body: unknown) => void }[] = [];
  vi.stubGlobal("fetch", vi.fn((url: string) =>
    new Promise<Response>((resolve) => requests.push({ url, answer: (body) => resolve(Response.json(body)) }))
  ));
  return requests;
}
const searchFor = (text: string) => {
  const box = screen.getByLabelText("Search BoardGameGeek");
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: "Enter" });
};
const renderSearch = () =>
  render(<GameSelectorDialog open mode="multi" bggOnly onOpenChange={vi.fn()} onSelect={vi.fn()} />);

it("shows only the latest search, and keeps the selection", async () => {
  const requests = manualApi();
  renderSearch();

  searchFor("catan");
  requests[0].answer({ results: [found("13", "Catan")], more: null });
  fireEvent.click(await screen.findByRole("checkbox"));

  searchFor("azul");
  // Gone at once, not when the next answer comes
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  searchFor("age of war");
  requests[2].answer({ results: [found("155695", "Age of War", ["Reiner Knizia"])], more: null });
  expect(await screen.findByText("2014, Reiner Knizia")).toBeInTheDocument();
  requests[1].answer({ results: [found("230802", "Azul")], more: null }); // too late
  await new Promise((resolve) => setTimeout(resolve));

  expect(screen.queryByText("Azul")).not.toBeInTheDocument();
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  expect(screen.getByRole("list", { name: "Selected games" })).toHaveTextContent("Catan");
});

it("adds the next page below, each game once", async () => {
  const requests = manualApi();
  renderSearch();

  searchFor("war");
  requests[0].answer({ results: [found("1", "War One"), found("2", "War Two")], more: { q: "war", offset: 20 } });
  fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
  expect(requests[1].url).toBe("/api/bgg/search?q=war&offset=20");
  requests[1].answer({ results: [found("2", "War Two"), found("3", "War Three")], more: null });

  expect(await screen.findByText("War Three")).toBeInTheDocument();
  expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
});

it("says when nothing was found", async () => {
  const requests = manualApi();
  renderSearch();
  searchFor("qwxz");
  requests[0].answer({ results: [], more: null });
  expect(await screen.findByText(/No games found for "qwxz"/)).toBeInTheDocument();
});

it("does not repeat a search that is on its way, and gives up the one it replaces", async () => {
  manualApi();
  renderSearch();
  searchFor("catan");
  searchFor("catan");
  expect(fetch).toHaveBeenCalledTimes(1);
  searchFor("azul");
  expect(vi.mocked(fetch).mock.calls.map(([, init]) => init!.signal!.aborted)).toEqual([true, false]);
});

it("says which designer it looked for", async () => {
  const requests = manualApi();
  renderSearch();
  searchFor("war nobody");
  requests[0].answer({ results: [], more: { q: "war", designer: "nobody", offset: 100 } });
  expect(await screen.findByText(/first 100 games named "war" is by "nobody"/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Keep looking" })).toBeInTheDocument();
});
