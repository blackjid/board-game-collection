import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { OwnershipPanel } from "./OwnershipPanel";
import type { Ownership } from "@/lib/ownership";

const record: Ownership = {
  previouslyOwned: true,
  synced: false,
  acquisitionDate: "2024-03-01",
  notes: "A gift",
};

// The checkbox measures itself; jsdom can't
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const fetchMock = vi.fn();
global.fetch = fetchMock;

describe("OwnershipPanel", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
  });

  it("shows the badge, the calendar day and notes, without editing for non-admins", () => {
    render(<OwnershipPanel gameId="1" ownership={record} canEdit={false} />);

    expect(screen.getByText("Previously owned")).toBeInTheDocument();
    expect(screen.getByText("Acquired Mar 1, 2024")).toBeInTheDocument();
    expect(screen.getByText("A gift")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("saves what an admin changes", async () => {
    render(<OwnershipPanel gameId="1" ownership={record} canEdit />);

    fireEvent.click(screen.getByRole("button", { name: "Edit collection details" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Previously owned" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/games/1/ownership");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      acquisitionDate: "2024-03-01",
      notes: "A gift",
      owned: true,
    });
  });

  it("leaves owned to the sync for synced games", () => {
    render(<OwnershipPanel gameId="1" ownership={{ ...record, synced: true }} canEdit />);

    fireEvent.click(screen.getByRole("button", { name: "Edit collection details" }));

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
});
