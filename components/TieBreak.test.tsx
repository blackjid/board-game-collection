import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { stubBrowser } from "@/test/http";
import { TieBreak } from "./TieBreak";
import type { TieBreakInfo } from "@/lib/pick-sessions";

const games = [
  { id: "a", name: "Azul" },
  { id: "b", name: "Brass" },
];
const open: TieBreakInfo = {
  status: "open",
  gameIds: ["a", "b"],
  voterIds: ["p1", "p2", "p3"],
  votedPlayerIds: [],
  winnerId: null,
  counts: null,
};

function show(tieBreak: TieBreakInfo, over: { playerId?: string; isHost?: boolean } = {}) {
  const onAction = vi.fn().mockResolvedValue(undefined);
  render(
    <TieBreak
      tieBreak={tieBreak}
      games={games}
      playerId="p1"
      isHost={false}
      onAction={onAction}
      {...over}
    />
  );
  return onAction;
}

const click = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

describe("TieBreak", () => {
  beforeEach(stubBrowser);

  it("lets the host start the vote", async () => {
    const onAction = show({ ...open, status: "available" }, { isHost: true });
    await click("Vote to break the tie");
    expect(onAction).toHaveBeenCalledWith("start", undefined);
  });

  it("tells the others to wait for the host", () => {
    show({ ...open, status: "available" });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/The host can start/)).toBeInTheDocument();
  });

  it("sends one vote for a double click, then offers no other", async () => {
    let finish = () => {};
    const onAction = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const props = { games, playerId: "p1", isHost: false, onAction };
    const { rerender } = render(<TieBreak tieBreak={open} {...props} />);

    await click("Vote for Brass");
    await click("Vote for Brass");
    await click("Vote for Azul");
    expect(onAction.mock.calls).toEqual([["vote", "b"]]);

    rerender(<TieBreak tieBreak={{ ...open, votedPlayerIds: ["p1"] }} {...props} />);
    await act(async () => finish());

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    // Focus lands on what happened, not on the page
    expect(document.activeElement).toHaveTextContent("Vote sent");
  });

  it("gives no vote to a player who did not swipe", () => {
    show(open, { playerId: "p9" });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/Only players who swiped vote/)).toBeInTheDocument();
  });

  it("asks before ending with votes missing", async () => {
    const onAction = show({ ...open, votedPlayerIds: ["p1"] }, { isHost: true });
    await click("End the tie-break now");
    await click("Cancel");
    expect(onAction).not.toHaveBeenCalled();

    await click("End the tie-break now");
    await click("End tie-break");
    expect(onAction).toHaveBeenCalledWith("end", undefined);
  });

  it("shows no vote buttons after voting, but lets the host end it", () => {
    show({ ...open, votedPlayerIds: ["p1"] }, { isHost: true });
    expect(screen.queryByRole("button", { name: /Vote for/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "End the tie-break now" })).toBeInTheDocument();
    expect(screen.getByText(/1 of 3 voted/)).toBeInTheDocument();
  });

  it("offers a visitor no vote", () => {
    show(open, { playerId: "" });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("names the winner, and says when the draw decided", () => {
    show({ ...open, status: "done", winnerId: "a", counts: { a: 1, b: 1 } });
    expect(screen.getByText("Azul wins the tie-break.")).toBeInTheDocument();
    expect(screen.getByText(/the draw decided/)).toBeInTheDocument();
  });
});
