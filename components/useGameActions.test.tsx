import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GameKebab } from "./GameMenuItems";
import { useGameActions } from "./useGameActions";
import { toListGame, type GameListData } from "@/lib/game-data";
import { gameData } from "@/test/factories";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const fetchMock = vi.fn();
global.fetch = fetchMock;

const azul: GameListData = {
  ...toListGame(gameData({ id: "1", name: "Azul", lastScraped: "2026-01-01T00:00:00Z" })),
  collections: [{ id: "main", name: "Main", type: "manual" }],
};

function Row({ game }: { game: GameListData }) {
  const [actions, dialogs] = useGameActions();
  return (
    <>
      <GameKebab {...actions} game={game} onLogPlay={vi.fn()} onSelect={vi.fn()} onScrape={vi.fn()} />
      {dialogs}
    </>
  );
}

const open = async (more: Partial<GameListData> = {}) => {
  render(<Row game={{ ...azul, ...more }} />);
  fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
  return (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
};

describe("a game's menu in a list", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({
      ok: true,
      json: async () => ({
        ownership: { previouslyOwned: false, acquisitionDate: "2024-03-01", notes: "A gift" },
        loan: { playerId: "p", to: "Robin", lentAt: "2026-12-01", returnedAt: null, note: "The blue box" },
      }),
    });
  });

  const middle = ["Edit details", "Change cover", "Refresh", "View on BGG"];
  it.each([
    ["owned", {}, ["Lend", ...middle, "No longer owned"]],
    ["lent", { lentTo: "Robin" }, ["Returned", "Edit loan", ...middle, "No longer owned"]],
    ["once owned", { previouslyOwned: true }, [...middle, "Own again"]],
  ])("keeps one order: %s", async (_name, more, own) => {
    expect(await open(more)).toEqual(["Log play", "Select", ...own, "Delete game"]);
  });

  it("asks for the date and notes the list does not carry", async () => {
    await open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit details" }));
    expect(await screen.findByLabelText("Acquired on")).toHaveValue("2024-03-01");
    expect(screen.getByLabelText("Notes")).toHaveValue("A gift");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/games/1/ownership");
  });

  it("asks for the loan to correct", async () => {
    await open({ lentTo: "Robin" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit loan" }));
    expect(await screen.findByLabelText(/Note/)).toHaveValue("The blue box");
  });

  it("takes a once owned game back", async () => {
    await open({ previouslyOwned: true });
    fireEvent.click(screen.getByRole("menuitem", { name: "Own again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ owned: true });
  });
});
