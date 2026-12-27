import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PlayerStatsView } from "./PlayerStatsView";
import { PlayerName } from "./PlayerName";
import { peaks } from "./ColumnChart";
import { YearPicker } from "./YearPicker";
import { StatsView } from "./StatsView";
import type { PlayerStats, Stats } from "@/lib/stats";

const player = (decided: number, wins: number): PlayerStats => ({
  name: "Bo",
  plays: 6,
  decided,
  wins,
  lastPlayed: new Date("2026-01-01T12:00:00Z"),
  favouriteGames: [{ id: "g", name: "Azul", count: 6, wins, image: null }],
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
    expect(screen.getByText("win rate needs 5 plays with a result")).toBeInTheDocument();

    rerender(<PlayerStatsView stats={player(5, 2)} />);
    expect(screen.getByText("40%")).toBeInTheDocument();
  });

  it("should say so when there are no plays", () => {
    const empty = { recap: null, neverPlayed: [{ id: "g", name: "Azul" }] } as unknown as Stats;

    render(<StatsView stats={empty} />);

    expect(screen.getByText("No plays logged yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Azul" })).toHaveAttribute("href", "/game/g");
  });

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
    firstYear: 2026,
    olderYears: false,
    timeline: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    mostPlayed: [],
    players: [],
    locations: [],
  };
  const withRecap = (changes: object) =>
    ({
      recap: { ...recap, ...changes },
      years: [2026],
      hIndex: 1,
      neverPlayed: [],
    }) as unknown as Stats;

  it("should say who won a year and draw each month for screen readers", () => {
    const { rerender } = render(<StatsView stats={withRecap({ decided: 1 })} />);
    expect(screen.getByText("Only guests won")).toBeInTheDocument();
    expect(screen.getByText("No tracked players", { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText("Busiest: Mar, 1")).toBeInTheDocument();
    const months = screen.getByRole("list", { name: "Plays per month in 2026" });
    expect(months.children).toHaveLength(12);
    expect(months.children[2]).toHaveTextContent("Mar: 1 play");

    rerender(<StatsView stats={withRecap({ decided: 0 })} />);
    expect(screen.getByText("No competitive winner")).toBeInTheDocument();
  });

  it("should draw every year over all time, gaps included", () => {
    render(<StatsView stats={withRecap({ year: "all", firstYear: 2024, timeline: [2, 0, 3] })} />);

    const years = screen.getByRole("list", { name: "Plays per year, all time" });
    expect(years.children[1]).toHaveTextContent("2025: 0 plays");
    expect(screen.queryByText("played for the first time")).not.toBeInTheDocument();
  });

  it("should say when the chart leaves older years out, and write years in full", () => {
    const timeline = [4, ...Array(18).fill(0), 4];
    render(
      <StatsView stats={withRecap({ year: "all", firstYear: 2007, olderYears: true, timeline })} />
    );

    const years = screen.getByRole("list", { name: "Plays per year, latest 20 years" });
    expect(years.children[0]).toHaveTextContent("2007: 4 plays");
    expect(years.children[0]).toHaveTextContent("’07");
    expect(screen.getByRole("heading", { name: "Plays per year, latest 20 years" })).toBeInTheDocument();
    expect(screen.getByText("Busiest: 2007, 2026 (4)")).toBeInTheDocument();
  });

  it("should mark the shown year in the year menu", () => {
    render(<YearPicker years={[2026, 2025]} selected={2025} />);
    fireEvent.click(screen.getByRole("button", { name: "Year: 2025" }));

    expect(screen.getByRole("menuitem", { name: "2025" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("menuitem", { name: "All time" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("menuitem", { name: "All time" })).toHaveAttribute("href", "/stats?year=all");
  });

  it("should point at no column when too many share the top", () => {
    const columns = (...values: number[]) => values.map((value, i) => ({ label: String(i), value }));

    expect(peaks(columns(0, 2, 2, 2, 2))).toEqual([]);
    expect(peaks(columns(0, 3, 2)).map((c) => c.label)).toEqual(["1"]);
    expect(peaks(columns(0, 0))).toEqual([]);
  });

  it("should give a table win rate only with enough results", () => {
    const players = [
      { id: "a", name: "Ana", plays: 9, decided: 5, wins: 2 },
      { id: "b", name: "Bo", plays: 4, decided: 4, wins: 4 },
    ];
    render(<StatsView stats={withRecap({ players })} />);

    expect(screen.getByRole("row", { name: /Ana/ })).toHaveTextContent("40%");
    expect(screen.getByRole("row", { name: /Bo/ })).toHaveTextContent("Too few results");
    expect(screen.getByRole("link", { name: "Ana" })).toHaveAttribute("href", "/players/a");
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
