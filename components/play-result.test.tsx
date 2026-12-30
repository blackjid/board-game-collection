// The optional scores and result part of the play form
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PlayFormDialog, type PlayFormStart } from "./PlayFormDialog";
import { stubBrowser, response, stubFetch } from "@/test/http";

const start = (overrides: Partial<PlayFormStart> = {}): PlayFormStart => ({
  players: ["Ann", "Bob"].map((name) => ({ name, playerId: null, isGuest: true })),
  playedAt: "2026-01-02",
  location: "",
  savedLocationId: null,
  duration: "",
  notes: "",
  expansionIds: [],
  ...overrides,
});

function open(initial = start()) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(
    <PlayFormDialog
      open
      onOpenChange={vi.fn()}
      title="Log"
      description="d"
      gameName="Azul"
      phoneTitle="Log a play"
      submitLabel="Save"
      savingLabel="Saving"
      errorFallback="Failed"
      start={() => initial}
      onSubmit={onSubmit}
    />
  );
  return onSubmit;
}

const toggle = () => screen.getByRole("button", { name: "Scores and result" });
const score = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(`Score of ${name}`), { target: { value } });
const trophy = (name: string) => screen.getByRole("button", { name: `${name} won` });
const won = (name: string) => trophy(name).getAttribute("aria-pressed") === "true";
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
const saved = async (onSubmit: ReturnType<typeof open>) => {
  save();
  await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  const { outcome, players } = onSubmit.mock.calls[0][0];
  return { outcome, players: players.map((p: Record<string, unknown>) => [p.isWinner, p.score, p.team]) };
};

beforeEach(() => {
  stubBrowser();
  stubFetch({ "GET /api/locations": response({ locations: [] }) });
});
afterEach(() => vi.unstubAllGlobals());

describe("scores and result", () => {
  it("is closed for a new play", () => {
    open();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("Score of Ann")).toBeNull();
  });

  it("marks the winner the scores give, until the user picks", async () => {
    const onSubmit = open();
    fireEvent.click(toggle());
    score("Ann", "10");
    expect(won("Ann")).toBe(false);
    score("Bob", "12");
    expect(won("Bob")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Lowest score wins" }));
    expect([won("Ann"), won("Bob")]).toEqual([true, false]);

    // Picked by hand: the scores no longer move it
    fireEvent.click(trophy("Bob"));
    score("Ann", "1");
    expect([won("Ann"), won("Bob")]).toEqual([true, true]);
    fireEvent.click(screen.getByRole("button", { name: "Use scores" }));
    expect([won("Ann"), won("Bob")]).toEqual([true, false]);

    expect(await saved(onSubmit)).toEqual({
      outcome: null,
      players: [[true, 1, null], [false, 12, null]],
    });
  });

  it("does not overwrite the winner of a saved play", () => {
    open(
      start({
        players: [
          { name: "Ann", playerId: null, isGuest: true, isWinner: true, score: 1 },
          { name: "Bob", playerId: null, isGuest: true, score: 5 },
        ],
      })
    );
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect([won("Ann"), won("Bob")]).toEqual([true, false]);
    expect(screen.getByRole("status")).toHaveTextContent("The scores suggest Bob.");
  });

  it("asks a co-op play for won or lost", async () => {
    const onSubmit = open();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole("radio", { name: "Co-op" }));
    expect(screen.queryByRole("button", { name: "Ann won" })).toBeNull();
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("won or lost");

    fireEvent.click(screen.getByRole("radio", { name: "We won" }));

    expect(await saved(onSubmit)).toEqual({
      outcome: "coop_won",
      players: [[true, null, null], [true, null, null]],
    });
  });

  it("picks the winner per team", async () => {
    const onSubmit = open(
      start({
        players: ["Ann", "Bob", "Cat"].map((name) => ({ name, playerId: null, isGuest: true })),
      })
    );
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole("radio", { name: "Teams" }));
    const team = (name: string, value: string) =>
      fireEvent.change(screen.getByLabelText(`Team of ${name}`), { target: { value } });
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a team");

    team("Ann", "A");
    fireEvent.click(trophy("Ann"));
    team("Bob", "A");
    team("Cat", "B");
    expect([won("Ann"), won("Bob"), won("Cat")]).toEqual([true, true, false]);

    expect(await saved(onSubmit)).toEqual({
      outcome: "team",
      players: [[true, null, "A"], [true, null, "A"], [false, null, "B"]],
    });
  });

  it("keeps a winner picked before the teams, and leaves a win with its team", () => {
    open(
      start({
        players: ["Ann", "Bob", "Cat"].map((name) => ({ name, playerId: null, isGuest: true })),
      })
    );
    fireEvent.click(toggle());
    fireEvent.click(trophy("Ann"));
    fireEvent.click(screen.getByRole("radio", { name: "Teams" }));
    const team = (name: string, value: string) =>
      fireEvent.change(screen.getByLabelText(`Team of ${name}`), { target: { value } });
    team("Bob", "A");
    team("Cat", "B");
    team("Ann", "A");
    expect([won("Ann"), won("Bob"), won("Cat")]).toEqual([true, true, false]);

    // Now the whole team by hand; Bob then moves to the losers
    fireEvent.click(trophy("Ann"));
    fireEvent.click(trophy("Ann"));
    team("Bob", "B");
    expect([won("Ann"), won("Bob"), won("Cat")]).toEqual([true, false, false]);
  });

  it("does not make everybody a winner when a won co-op play becomes competitive", async () => {
    const onSubmit = open(
      start({
        outcome: "coop_won",
        players: ["Ann", "Bob"].map((name) => ({ name, playerId: null, isGuest: true, isWinner: true })),
      })
    );
    fireEvent.click(screen.getByRole("radio", { name: "Competitive" }));

    expect(await saved(onSubmit)).toEqual({
      outcome: null,
      players: [[false, null, null], [false, null, null]],
    });
  });

  it("tells namesakes apart", () => {
    open(
      start({
        players: ["1", "2"].map((id) => ({ name: "Ann", playerId: id, isGuest: false, label: `Ann (${id})` })),
      })
    );
    fireEvent.click(toggle());
    score("Ann (1)", "3");
    score("Ann (2)", "5");
    expect(screen.getByRole("status")).toHaveTextContent("Winner from the scores: Ann (2).");
  });

  it("refuses a score that is not a number", async () => {
    const onSubmit = open();
    fireEvent.click(toggle());
    score("Ann", "ten");
    save();

    expect(await screen.findByRole("alert")).toHaveTextContent('The score of "Ann" is not a number');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
