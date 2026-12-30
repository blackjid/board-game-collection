import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LendDialog } from "./LendDialog";
import { GameMenuItems } from "./GameMenuItems";
import { OwnershipMenu, OwnershipPanel } from "./OwnershipPanel";
import { GameFlags } from "./GameFlags";
import { DropdownMenu, DropdownMenuContent } from "./ui/dropdown-menu";
import { toListGame } from "@/lib/game-data";
import { filterGames, listViewQuery, parseListView } from "@/lib/list-view";
import { localToday } from "@/lib/return-game";
import { gameData } from "@/test/factories";

const mockFetch = vi.fn();
global.fetch = mockFetch;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

const azul = { id: "1", name: "Azul" };
const loan = { playerId: "p", to: "Robin", lentAt: "2026-12-01", returnedAt: null, note: "The blue box" };
const main = [{ id: "main", name: "Main", type: "manual" }];
const listed = (more = {}) => ({ ...toListGame(gameData({ ...azul, collections: main })), ...more });
const sent = () => {
  const [url, { method, body }] = mockFetch.mock.calls.at(-1)!;
  return [method, url, JSON.parse(body)];
};

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () => (url.startsWith("/api/players") ? { players: [{ id: "p", displayName: "Robin" }] } : {}),
  }));
});

describe("LendDialog", () => {
  it("needs a person, and lends from today", async () => {
    const onSaved = vi.fn();
    render(<LendDialog game={azul} onClose={vi.fn()} onSaved={onSaved} />);
    expect(screen.getByRole("button", { name: "Lend" })).toBeDisabled();

    fireEvent.click(screen.getByRole("combobox", { name: "To" }));
    expect(screen.queryByText("Not specified")).not.toBeInTheDocument();
    fireEvent.change(await screen.findByPlaceholderText("Search players..."), { target: { value: "Rob" } });
    fireEvent.click(await screen.findByText("Robin"));
    fireEvent.click(screen.getByRole("button", { name: "Lend" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent()).toEqual(["POST", "/api/games/1/loan", { playerId: "p", lentAt: localToday(), note: "" }]);
  });

  it("corrects an open loan, and stays open when that fails", async () => {
    const onClose = vi.fn();
    mockFetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: "This game is not lent out" }) });
    render(<LendDialog game={azul} loan={loan} onClose={onClose} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: "Both boxes" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("This game is not lent out")).toBeInTheDocument();
    expect(sent()).toEqual(["PATCH", "/api/games/1/loan", { playerId: "p", lentAt: "2026-12-01", note: "Both boxes" }]);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("where a loan shows", () => {
  const menu = (game: ReturnType<typeof listed>) => {
    render(
      <DropdownMenu open>
        <DropdownMenuContent>
          <GameMenuItems game={game} onLend={vi.fn()} onReturn={vi.fn()} onEditLoan={vi.fn()} />
        </DropdownMenuContent>
      </DropdownMenu>
    );
    return screen.getAllByRole("menuitem").map((item) => item.textContent);
  };

  it("offers to lend an owned game", () => {
    expect(menu(listed())).toContain("Lend");
  });

  it("offers a lent one's return instead", () => {
    const items = menu(listed({ lentTo: "Robin" }));
    expect(items).toEqual(expect.arrayContaining(["Returned", "Edit loan"]));
    expect(items).not.toContain("Lend");
  });

  it.each([{ collections: [] }, { previouslyOwned: true }])("offers nothing for one not owned: %j", (more) => {
    expect(menu(listed(more))).not.toContain("Lend");
  });

  it("is said on the card and the game page", () => {
    render(<GameFlags game={listed({ lentTo: "Robin" })} />);
    expect(screen.getByText("Lent to Robin")).toBeInTheDocument();

    render(
      <OwnershipPanel
        game={azul}
        canEdit
        ownership={{ previouslyOwned: false, acquisitionDate: null, notes: null, contributor: null }}
        loans={[loan, { ...loan, to: "Kim", returnedAt: "2026-12-20" }, { ...loan, to: "Lee", returnedAt: loan.lentAt }]}
      />
    );
    expect(screen.getByText(/Robin, since Dec 1, 2026/)).toBeInTheDocument();
    expect(screen.getByText("Kim, Dec 1, 2026 – Dec 20, 2026")).toBeInTheDocument();
    expect(screen.getByText("Lee, Dec 1, 2026")).toBeInTheDocument();
  });

  it("is ended from the game page's menu", async () => {
    render(<OwnershipMenu game={listed({ lentTo: "Robin" })} copy={{ loan, ownership: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "Game actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Returned" }));
    await waitFor(() => expect(sent()).toEqual(["PATCH", "/api/games/1/loan", { returnedAt: localToday() }]));
  });

  it("filters the list, only while something is lent", () => {
    const options = { canSeePlays: true, isAutomatic: false, canFilterLent: true };
    const view = parseListView(new URLSearchParams("lent=1"), options);
    const games = [listed({ lentTo: "Robin" }), listed({ id: "2" })];
    expect(filterGames(games, view).matches.map((game) => game.id)).toEqual(["1"]);
    expect(listViewQuery(new URLSearchParams(), view, options)).toBe("?lent=1");
    expect(parseListView(new URLSearchParams("lent=1"), { ...options, canFilterLent: false }).lent).toBe(false);
  });
});
