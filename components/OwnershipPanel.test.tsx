import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { OwnershipPanel } from "./OwnershipPanel";
import type { Ownership } from "@/lib/ownership";

const game = { id: "1", name: "Azul" };
const record: Ownership = {
  previouslyOwned: true,
  synced: false,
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
    expect(screen.getByText("Acquired Mar 1, 2024")).toBeInTheDocument();
    expect(screen.getByText("A gift")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("saves the date and notes", async () => {
    render(<OwnershipPanel game={game} ownership={record} canEdit />);
    click("Edit collection details");
    click("Save");

    expect(await request()).toEqual([
      "PATCH",
      "/api/games/1/ownership",
      { acquisitionDate: "2024-03-01", notes: "A gift" },
    ]);
  });

  it("adds a game that was never in the collection, for those who may edit", async () => {
    const { rerender } = render(<OwnershipPanel game={game} ownership={null} canEdit={false} />);
    expect(screen.queryByText("Not in your collection")).not.toBeInTheDocument();

    rerender(<OwnershipPanel game={game} ownership={null} canEdit />);
    click("Add to Collection");
    expect(await request()).toEqual(["PATCH", "/api/games/1", { isActive: true }]);
  });

  it.each([
    [false, "I own this again"],
    [true, "I still own this"],
  ])("takes a previously owned game back (synced: %s)", async (synced, label) => {
    render(<OwnershipPanel game={game} ownership={{ ...record, synced }} canEdit />);
    expect(screen.queryByRole("button", { name: "Remove from Collection" })).not.toBeInTheDocument();
    click(label);
    expect(await request()).toEqual(["PATCH", "/api/games/1/ownership", { owned: true }]);
  });

  it.each([
    [/No longer own it/, "PATCH", { owned: false }],
    [/Added by mistake/, "DELETE", undefined],
  ])("removes an owned game: %s", async (option, method, body) => {
    render(<OwnershipPanel game={game} ownership={owned} canEdit />);
    click("Remove from Collection");
    expect(fetchMock).not.toHaveBeenCalled();
    click(option);
    expect(await request()).toEqual([method, "/api/games/1/ownership", body]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("offers no mistake for a synced game: the sync would add it back", () => {
    render(<OwnershipPanel game={game} ownership={{ ...owned, synced: true }} canEdit />);
    click("Remove from Collection");
    expect(screen.getByRole("button", { name: /No longer own it/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Added by mistake/ })).not.toBeInTheDocument();
  });

  it("stays open with the reason when it fails", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: "Not now" }) });
    render(<OwnershipPanel game={game} ownership={owned} canEdit />);
    click("Remove from Collection");
    click(/Added by mistake/);
    expect(await screen.findByText("Not now")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
