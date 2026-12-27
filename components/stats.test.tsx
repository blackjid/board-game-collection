import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlayerStatsView } from "./PlayerStatsView";
import { PlayerName } from "./PlayerName";
import { StatsView } from "./StatsView";
import type { PlayerStats, Stats } from "@/lib/stats";

const player = (decided: number, wins: number): PlayerStats => ({
  name: "Bo",
  plays: 6,
  decided,
  wins,
  lastPlayed: new Date("2026-01-01T12:00:00Z"),
  favouriteGames: [{ id: "g", name: "Azul", count: 6, wins }],
  partners: [],
  recentPlays: [],
});

describe("formatDay", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("should keep the UTC day whatever the server's time zone", async () => {
    vi.stubEnv("TZ", "America/Santiago");
    vi.resetModules();
    const { formatDay } = await import("@/lib/format-day");

    expect(formatDay(new Date("2026-03-05T00:30:00Z"))).toBe("Mar 5, 2026");
  });
});

describe("statistics views", () => {
  it("should show a win rate only with enough plays with a winner", () => {
    const { rerender } = render(<PlayerStatsView stats={player(4, 4)} />);
    expect(screen.queryByText("100%")).not.toBeInTheDocument();
    expect(screen.getByText("Needs 5 plays with a winner marked")).toBeInTheDocument();

    rerender(<PlayerStatsView stats={player(5, 2)} />);
    expect(screen.getByText("40%")).toBeInTheDocument();
  });

  it("should say so when there are no plays", () => {
    const empty = { recap: null, neverPlayed: [{ id: "g", name: "Azul" }] } as unknown as Stats;

    render(<StatsView stats={empty} />);

    expect(screen.getByText("No plays logged yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Azul" })).toHaveAttribute("href", "/game/g");
  });

  it("should say who won a year and draw each month for screen readers", () => {
    const recap = {
      year: 2026,
      plays: 1,
      games: 1,
      newGames: 1,
      days: 1,
      decided: 1,
      topGames: [{ id: "g", name: "Azul", count: 1 }],
      mostActive: [],
      mostWins: [],
      months: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };
    const stats = (decided: number) =>
      ({
        recap: { ...recap, decided },
        years: [2026],
        neverPlayed: [],
        mostPlayed: [],
        players: [],
        locations: [],
      }) as unknown as Stats;

    const { rerender } = render(<StatsView stats={stats(1)} />);
    expect(screen.getByText("Only guests won")).toBeInTheDocument();
    expect(screen.getByText("No tracked players", { selector: "dd" })).toBeInTheDocument();
    const months = screen.getByRole("list", { name: "Plays per month in 2026" });
    expect(months.children).toHaveLength(12);
    expect(months.children[2]).toHaveTextContent("Mar: 1 play");

    rerender(<StatsView stats={stats(0)} />);
    expect(screen.getByText("No winner marked")).toBeInTheDocument();
  });

  it("should link tracked players only", () => {
    const base = { id: "r", name: "Ana", isWinner: false, score: null, team: null };
    render(
      <>
        <PlayerName player={{ ...base, playerId: "a1", label: "Ana Rojas" }} />
        <PlayerName player={{ ...base, name: "Guest", playerId: null }} />
      </>
    );

    expect(screen.getByRole("link", { name: "Ana Rojas" })).toHaveAttribute("href", "/players/a1");
    expect(screen.queryByRole("link", { name: "Guest" })).not.toBeInTheDocument();
  });
});
