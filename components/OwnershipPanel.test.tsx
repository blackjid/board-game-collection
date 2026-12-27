import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { OwnershipMenu, OwnershipPanel } from "./OwnershipPanel";
import type { Ownership } from "@/lib/ownership";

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
    expect(screen.getByText("Acquired Mar 1, 2024")).toBeInTheDocument();
    expect(screen.getByText("A gift")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows nothing for an owned game without a date or notes", () => {
    const { container } = render(
      <OwnershipPanel game={game} ownership={{ ...owned, acquisitionDate: null, notes: null }} canEdit />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("adds a game that was never in the collection, for those who may edit", async () => {
    const { rerender } = render(<OwnershipPanel game={game} ownership={null} canEdit={false} />);
    expect(screen.queryByText("Not in your collection")).not.toBeInTheDocument();

    rerender(<OwnershipPanel game={game} ownership={null} canEdit />);
    click("Add to Collection");
    expect(await request()).toEqual(["PATCH", "/api/games/1", { isActive: true }]);
  });
});

describe("OwnershipMenu", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
  });

  const open = (ownership: Ownership) => {
    render(<OwnershipMenu game={game} ownership={ownership} />);
    click("Collection actions");
  };
  const choose = async (name: string) =>
    fireEvent.click(await screen.findByRole("menuitem", { name }));

  it("saves the date and notes", async () => {
    open(record);
    await choose("Edit Collection Details");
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
    await choose("Edit Collection Details");
    fireEvent.change(await screen.findByLabelText("Notes"), { target: { value: "From Ana" } });
    click("Save");
    expect(await screen.findByText("Busy")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveValue("From Ana");
  });

  it("takes a previously owned game back", async () => {
    open(record);
    expect(screen.queryByRole("menuitem", { name: "Remove from Collection" })).not.toBeInTheDocument();
    await choose("I Own This Again");
    expect(await request()).toEqual(["PATCH", "/api/games/1/ownership", { owned: true }]);
  });

  it.each([
    [/No longer own it/, "PATCH", { owned: false }],
    [/Added by mistake/, "DELETE", undefined],
  ])("removes an owned game: %s", async (option, method, body) => {
    open(owned);
    await choose("Remove from Collection");
    const reason = await screen.findByRole("button", { name: option });
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(reason);
    expect(await request()).toEqual([method, "/api/games/1/ownership", body]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("stays open with the reason when removing fails", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: "Not now" }) });
    open(owned);
    await choose("Remove from Collection");
    fireEvent.click(await screen.findByRole("button", { name: /Added by mistake/ }));
    expect(await screen.findByText("Not now")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
