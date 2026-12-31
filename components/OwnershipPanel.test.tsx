import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { OwnershipMenu, OwnershipPanel } from "./OwnershipPanel";
import { toListGame } from "@/lib/game-data";
import type { Ownership } from "@/lib/ownership";
import { gameData } from "@/test/factories";

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const game = { id: "1", name: "Azul" };
const record: Ownership = {
  previouslyOwned: true,
  acquisitionDate: "2024-03-01",
  notes: "A gift",
};
const owned: Ownership = { ...record, previouslyOwned: false };

const fetchMock = vi.fn();
global.fetch = fetchMock;

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** The one request made: [method, url, body] */
const request = async () => {
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  const [url, init] = fetchMock.mock.calls[0];
  return [init.method, url, init.body && JSON.parse(init.body)];
};

describe("OwnershipPanel", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
  });

  it("shows the badge, the calendar day and notes, without editing for others", () => {
    render(<OwnershipPanel game={game} ownership={record} canEdit={false} />);

    expect(screen.getByText("Previously owned")).toBeInTheDocument();
    expect(screen.getByText("Acquired").nextSibling).toHaveTextContent("Mar 1, 2024");
    expect(screen.getByText("A gift")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the contributor and links to the lists the game is in", () => {
    render(
      <OwnershipPanel
        game={game}
        ownership={{ ...owned, contributor: "Alex" }}
        lists={[{ name: "Party", slug: "party", contributor: "Sam" }]}
        canEdit={false}
      />
    );
    expect(screen.getByText("Contributor").nextSibling).toHaveTextContent("Alex");
    expect(screen.getByRole("link", { name: "Party" })).toHaveAttribute("href", "/lists/party");
    expect(screen.getByRole("listitem")).toHaveTextContent("Party, from Sam");
  });

  it("says when an owned game has nothing recorded, without actions", () => {
    render(
      <OwnershipPanel game={game} ownership={{ ...owned, acquisitionDate: null, notes: null }} canEdit />
    );
    expect(screen.getByText(/No acquisition date or notes yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("adds a game that was never in the collection, for those who may edit", async () => {
    const { rerender } = render(<OwnershipPanel game={game} ownership={null} canEdit={false} />);
    expect(screen.getByText("Not in your collection")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(<OwnershipPanel game={game} ownership={null} canEdit />);
    click("Add to collection");
    expect(await request()).toEqual(["PATCH", "/api/games/1", { isActive: true }]);
  });
});

const menuFor = (ownership: Ownership | null) => (
  <OwnershipMenu
    game={{
      ...toListGame(gameData(game)),
      collections: ownership && !ownership.previouslyOwned ? [{ id: "main", name: "Main", type: "manual" }] : [],
      previouslyOwned: ownership?.previouslyOwned,
    }}
    copy={{ ownership, loan: null }}
  />
);

describe("OwnershipMenu", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
  });

  const open = (ownership: Ownership) => {
    render(menuFor(ownership));
    click("Game actions");
  };
  const choose = async (name: string) =>
    fireEvent.click(await screen.findByRole("menuitem", { name }));

  it("saves the date and notes", async () => {
    open(record);
    await choose("Edit details");
    expect(await screen.findByLabelText("Acquired on")).toHaveValue("2024-03-01");
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "From Ana" } });
    click("Save");

    expect(await request()).toEqual([
      "PATCH",
      "/api/games/1/ownership",
      { acquisitionDate: "2024-03-01", notes: "From Ana" },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps what was typed when saving fails", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: "Busy" }) });
    open(owned);
    await choose("Edit details");
    fireEvent.change(await screen.findByLabelText("Notes"), { target: { value: "From Ana" } });
    click("Save");
    expect(await screen.findByText("Busy")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveValue("From Ana");
  });

  it("takes a previously owned game back", async () => {
    open(record);
    expect(screen.queryByRole("menuitem", { name: "No longer owned" })).not.toBeInTheDocument();
    await choose("Own again");
    expect(await request()).toEqual(["PATCH", "/api/games/1/ownership", { owned: true }]);
  });

  it("removes at once, with an undo", async () => {
    open(owned);
    await choose("No longer owned");
    expect(await request()).toEqual(["PATCH", "/api/games/1/ownership", { owned: false }]);
    await waitFor(() => expect(vi.mocked(toast)).toHaveBeenCalled());

    const { action } = vi.mocked(toast).mock.calls[0][1] as unknown as { action: { onClick: () => void } };
    fetchMock.mockClear();
    action.onClick();
    expect(await request()).toEqual(["PATCH", "/api/games/1/ownership", { owned: true }]);
  });

  describe("deleting", () => {
    const deletion = { plays: 0, asExpansion: 0, lists: 0, lockedLists: [], hasNotes: false, loans: 0, rulebooks: 0, hasHouseRules: false, blockedBy: 0 };
    const answer = (found: object, remove: object = { ok: true, json: async () => ({}) }) =>
      fetchMock.mockImplementation(async (_url, init) =>
        init?.method === "DELETE"
          ? remove
          : { ok: true, json: async () => ({ deletion: { ...deletion, ...found } }) }
      );
    const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE");

    it("says what goes, then deletes and leaves the page", async () => {
      answer({ plays: 12, lists: 2, lockedLists: ["Party"], hasNotes: true, loans: 1 });
      open(owned);
      await choose("Delete game");
      const button = await screen.findByRole("button", { name: "Delete game and 12 plays" });
      expect(screen.getByText("12 plays, with players and scores")).toBeInTheDocument();
      expect(screen.getByText("Its place in 2 lists, locked ones included: Party")).toBeInTheDocument();
      expect(screen.getByText(/cannot be undone/)).toBeInTheDocument();
      expect(deletes()).toEqual([]);

      fireEvent.click(button);
      await waitFor(() => expect(deletes()).toHaveLength(1));
      const [url, init] = deletes()[0];
      expect([url, JSON.parse(init.body)]).toEqual(["/api/games/1", { plays: 12 }]);
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("is offered for a game that was never in the collection", async () => {
      answer({});
      render(menuFor(null));
      click("Game actions");
      expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual([
        "Change cover",
        "Refresh",
        "View on BGG",
        "Delete game",
      ]);
      await choose("Delete game");
      expect(await screen.findByText(/no plays or notes/)).toBeInTheDocument();
    });

    it("cannot go on over plays someone else logged", async () => {
      answer({ plays: 3, blockedBy: 2 });
      open(owned);
      await choose("Delete game");
      expect(await screen.findByText(/someone else logged 2 plays/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
    });

    it("stays open with the reason when it fails", async () => {
      answer({}, { ok: false, status: 409, json: async () => ({ error: "Not now" }) });
      open(owned);
      await choose("Delete game");
      await waitFor(() => expect(screen.getByRole("button", { name: "Delete game" })).toBeEnabled());
      click("Delete game");
      expect(await screen.findByText("Not now")).toBeInTheDocument();
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    });
  });
});
