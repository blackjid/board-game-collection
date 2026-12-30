import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { response, stubBrowser } from "@/test/http";
import { WaitingPlays } from "./WaitingPlays";

const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const stored = {
  clientId: "c1",
  userId: "u1",
  gameId: "g1",
  gameName: "Azul",
  expansions: [],
  refused: 'There is more than one player named "Pili".',
  values: {
    playedAt: "2026-12-28T12:00:00.000Z",
    location: "",
    savedLocationId: null,
    duration: 45,
    notes: "",
    outcome: null,
    players: [
      { name: "Pili", isWinner: true, score: 12, team: null, track: true },
      { name: "Zoe", isWinner: false, score: 3, team: null, track: false },
    ],
    expansionIds: [],
  },
};
const kept = () => JSON.parse(localStorage.getItem("waiting-plays") ?? "[]");

describe("WaitingPlays", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    stubBrowser();
    router.refresh.mockClear();
    fetchMock.mockReset().mockImplementation(async () => response({ play: { id: "p" } }));
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem("waiting-plays", JSON.stringify([stored]));
  });

  it("shows nothing when nothing waits for this user", () => {
    render(<WaitingPlays userId="u2" />);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("shows the play with why it was refused, and sends it when asked", async () => {
    render(<WaitingPlays userId="u1" />);
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("Azul");
    expect(row).toHaveTextContent("Pili 12 (winner)");
    expect(row).toHaveTextContent(`Couldn't be sent: There is more than one player named "Pili".`);

    fireEvent.click(screen.getByRole("button", { name: "Send now" }));
    await waitFor(() => expect(screen.queryByRole("listitem")).not.toBeInTheDocument());
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("edits what is kept, starting from what was entered", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<WaitingPlays userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit play of Azul" }));

    const dialog = await screen.findByRole("dialog", { name: "Edit play - Azul" });
    expect(within(dialog).getByLabelText("Duration (optional)")).toHaveValue(45);
    expect(within(dialog).getByRole("button", { name: "Zoe is a guest" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(within(dialog).getByLabelText("Notes (optional)"), { target: { value: "By the lake" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(kept()[0]).toMatchObject({ edited: true, values: { notes: "By the lake" } }));
    expect(kept()[0].refused).toBeUndefined();
    expect(kept()[0].values.players).toEqual(stored.values.players);
    vi.restoreAllMocks();
  });

  it("removes one only after asking", async () => {
    render(<WaitingPlays userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: "Remove play of Azul" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(kept()).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(kept()).toEqual([]));
  });

  it("on a game's page shows only that game's, marked as not sent", () => {
    const other = { ...stored, clientId: "c2", gameId: "g2", gameName: "Catan", refused: undefined };
    localStorage.setItem("waiting-plays", JSON.stringify([stored, other]));
    render(<WaitingPlays userId="u1" gameId="g2" />);
    expect(screen.getByRole("listitem")).toHaveTextContent("Dec 28");
    expect(screen.getByRole("listitem")).toHaveTextContent("Waiting to be sent");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit play of Catan" })).toBeInTheDocument();
  });
});
