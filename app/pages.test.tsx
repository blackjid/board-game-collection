import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/plays", () => ({ getGamePlaysPage: vi.fn(async () => ({ items: [], nextCursor: null, total: 0 })) }));
vi.mock("@/lib/games", () => ({
  getActiveGames: vi.fn(async () => []),
  getPreviouslyOwnedGames: vi.fn(async () => []),
}));
vi.mock("@/lib/play-calendar", () => ({ getPlaySummary: vi.fn(), getPlayFilterOptions: vi.fn() }));
vi.mock("@/lib/players", () => ({ getPlayerIdOfUser: vi.fn(async () => null) }));
vi.mock("@/lib/stats", () => ({ getStats: vi.fn(), getPlayerStats: vi.fn() }));
vi.mock("@/lib/year-review", () => ({ getYearReview: vi.fn(), reviewYears: () => [] }));
vi.mock("@/components/StatsView", () => ({ StatsView: () => null }));
vi.mock("@/components/PlayerStatsView", () => ({ PlayerStatsView: () => null }));
vi.mock("./(main)/plays/PlaysClient", () => ({ PlaysClient: () => null }));
vi.mock("@/lib/cookies.server", () => ({ getSidebarOpen: vi.fn(async () => true) }));
vi.mock("@/components/SettingsLayoutClient", () => ({ SettingsLayoutClient: () => null }));

import { getCurrentUser } from "@/lib/auth";
import { getGamePlaysPage } from "@/lib/plays";
import { getPlayFilterOptions, getPlaySummary } from "@/lib/play-calendar";
import PlaysPage from "./(main)/plays/page";
import { getStats, getPlayerStats } from "@/lib/stats";
import StatsPage from "./(main)/stats/page";
import { getYearReview } from "@/lib/year-review";
import YearReviewPage from "./(main)/stats/review/page";
import PlayerPage from "./(main)/players/[id]/page";
import SettingsLayout from "./(settings)/layout";
import ProfilePage from "./(main)/profile/page";

const as = (role: string | null) =>
  vi.mocked(getCurrentUser).mockResolvedValue(role ? ({ id: "u", role } as never) : null);

describe("server page guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends anonymous visitors of /plays to login without reading plays", async () => {
    as(null);

    await expect(PlaysPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT /login");
    expect(getGamePlaysPage).not.toHaveBeenCalled();
    expect(getPlaySummary).not.toHaveBeenCalled();
    expect(getPlayFilterOptions).not.toHaveBeenCalled();
  });

  it("shows /plays to a user", async () => {
    as("user");

    await expect(PlaysPage({ searchParams: Promise.resolve({}) })).resolves.toBeTruthy();
  });

  it("sends anonymous visitors of the statistics pages to login without reading them", async () => {
    as(null);

    await expect(StatsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT /login");
    await expect(PlayerPage({ params: Promise.resolve({ id: "p" }) })).rejects.toThrow("REDIRECT /login");
    await expect(YearReviewPage({ searchParams: Promise.resolve({ year: "2026" }) })).rejects.toThrow(
      `REDIRECT /login?redirect=${encodeURIComponent("/stats/review?year=2026")}`
    );
    expect(getYearReview).not.toHaveBeenCalled();
    expect(getStats).not.toHaveBeenCalled();
    expect(getPlayerStats).not.toHaveBeenCalled();
  });

  it.each([
    ["all", "all"],
    ["2025", 2025],
    ["nonsense", undefined],
    [undefined, undefined],
  ])("reads ?year=%s as %s", async (year, shown) => {
    as("user");
    vi.mocked(getStats).mockResolvedValue({ recap: null, years: [] } as never);

    await StatsPage({ searchParams: Promise.resolve({ year }) });

    expect(getStats).toHaveBeenCalledWith(shown);
  });

  it("sends anonymous visitors of /profile to login and back", async () => {
    as(null);

    await expect(ProfilePage()).rejects.toThrow("REDIRECT /login?redirect=/profile");
  });

  it.each([
    [null, "REDIRECT /login?redirect=/settings"],
    ["user", "REDIRECT /?error=unauthorized"],
  ])("keeps %s out of settings", async (role, redirect) => {
    as(role);

    await expect(SettingsLayout({ children: null })).rejects.toThrow(redirect as string);
  });

  it("shows settings to an admin", async () => {
    as("admin");

    await expect(SettingsLayout({ children: null })).resolves.toBeTruthy();
  });
});
