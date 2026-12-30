import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ImportPlays } from "./ImportPlays";
import type { BggPlaysPreview } from "@/lib/bgg-plays";

const fetchMock = vi.fn();
global.fetch = fetchMock;

const play = { date: "2023-02-15", count: 1, players: [], incomplete: false, maybeHere: false };
const preview: BggPlaysPreview = {
  plays: [
    { ...play, id: "1", game: "Bohnanza", count: 5, players: ["Ann", "MP"] },
    { ...play, id: "2", game: "Splendor", players: ["Zed"], maybeHere: true },
  ],
  people: [
    { name: "Ann", player: { id: "ann", displayName: "Ann" } },
    { name: "MP", player: null },
    { name: "Zed", player: null },
  ],
  here: 0, undated: 0, complete: true,
};
const answers = (...bodies: object[]) =>
  bodies.forEach((body) => fetchMock.mockResolvedValueOnce({ ok: true, json: async () => body }));

describe("ImportPlays", () => {
  beforeEach(() => void fetchMock.mockReset());

  it("shows what was found, then sends what is ticked and who is who", async () => {
    answers(preview, { plays: 5, games: 0 });
    const onImported = vi.fn();
    render(<ImportPlays username="me" onImported={onImported} />);
    fireEvent.click(screen.getByRole("button", { name: "Find plays" }));

    expect(await screen.findByRole("checkbox", { name: /Bohnanza\s*×5/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Splendor/ })).not.toBeChecked();
    expect(screen.getByLabelText("Ann")).toHaveTextContent("Ann");
    expect(screen.getByLabelText("MP")).toHaveTextContent("Guest");
    // In no ticked play
    expect(screen.queryByLabelText("Zed")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Import 5 plays" }));
    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ username: "me", ids: ["1"], people: { Ann: "ann" } });
    expect(screen.queryByText("Bohnanza")).not.toBeInTheDocument();
  });

  it("says when there is nothing to import", async () => {
    answers({ ...preview, plays: [], people: [], here: 13 });
    render(<ImportPlays username="me" onImported={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Find plays" }));
    expect(await screen.findByText(/all its plays are here/)).toBeInTheDocument();
  });

  it("needs an account", () => {
    render(<ImportPlays username="" onImported={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Find plays" })).toBeDisabled();
  });
});
