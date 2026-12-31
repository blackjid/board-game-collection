import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { playsPageProps } from "@/test/factories";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
import { PlaysClient } from "./PlaysClient";
import type { GamePlayData, PlaySummary } from "@/types/play";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const play = (id: string, name: string, playedAt: string): GamePlayData => ({
  id,
  gameId: id,
  loggedById: "u",
  playedAt,
  location: "Home",
  savedLocationId: null,
  duration: 60,
  notes: null,
  outcome: null,
  players: [{ id: `${id}-p`, name: "Ann", playerId: "1", isWinner: true, score: 86, team: null }],
  expansionsUsed: [],
  game: { id, name, thumbnail: null },
});

const december = play("c", "Catan", "2026-12-27T12:00:00Z");
const november = play("d", "Dixit", "2026-11-07T12:00:00Z");

const summary: PlaySummary = {
  days: {
    "2026-12-27": { count: 1, game: december.game! },
    // Not loaded at first
    "2026-11-07": { count: 1, game: november.game! },
  },
  winners: [{ id: "1", name: "Ann", wins: 2, color: 0 }],
  leaders: { "2026-12": { name: "Ann", wins: 1 } },
};

const page = (nextCursor: string | null) => (
  <SidebarProvider>
    <PlaysClient
      {...playsPageProps}
      summary={summary}
      plays={{ items: [december], nextCursor, total: 2 }}
      games={[]}
      currentUser={{ id: "u", name: null, email: "a@b.c", role: "user" }}
    />
  </SidebarProvider>
);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-10T12:00:00Z") });
  stubBrowser();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/plays");
});

describe("plays page", () => {
  it("groups plays by month and says who won", () => {
    render(page(null));

    const month = screen.getByRole("region", { name: "December 2026" });
    expect(within(month).getByText("1 play")).toBeInTheDocument();
    expect(month).toHaveTextContent("Ann 86 (winner)");
    expect(month).toHaveTextContent("Home, 60 min");
    expect(screen.getByText("1 play in December 2026. Ann won once.")).toBeInTheDocument();
  });

  it("loads down to a day picked in the calendar and focuses it", async () => {
    const fetchMock = stubFetch({
      "GET /api/plays": response({ plays: [november], nextCursor: null, total: 2 }),
    });
    render(page("cursor"));

    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    fireEvent.click(screen.getByRole("button", { name: "November 7: 1 play" }));

    await waitFor(() => expect(document.activeElement).toHaveAttribute("id", "day-2026-11-07"));
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/plays?cursor=cursor&limit=1",
    ]);
  });

  it("says at the calendar that a day failed to load, and never jumps later", async () => {
    stubFetch({ "GET /api/plays": failure("Down") });
    render(page("cursor"));

    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    fireEvent.click(screen.getByRole("button", { name: "November 7: 1 play" }));

    const calendar = screen.getByRole("complementary", { name: "Calendar" });
    expect(await within(calendar).findByRole("alert")).toHaveTextContent("Down");
    stubFetch({ "GET /api/plays": response({ plays: [november], nextCursor: null, total: 2 }) });
    fireEvent.click(screen.getByRole("button", { name: /load more/i }));
    await screen.findByRole("region", { name: "November 2026" });
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("asks once for a day clicked twice while it loads", () => {
    const fetchMock = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    render(page("cursor"));

    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    fireEvent.click(screen.getByRole("button", { name: "November 7: 1 play" }));
    fireEvent.click(screen.getByRole("button", { name: "November 7: 1 play" }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Loading plays…")).toBeInTheDocument();
  });

  it("has the calendar behind a button, which closes on the way to a day", async () => {
    render(page(null));
    const button = screen.getByRole("button", { name: "Calendar" });
    fireEvent.click(button);
    const popup = await screen.findByRole("dialog", { name: "Calendar" });
    fireEvent.click(within(popup).getByRole("button", { name: "December 27: 1 play" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toHaveAttribute("id", "day-2026-12-27");
    expect(button).not.toHaveFocus();
  });

  it("says what is special about a play", () => {
    render(
      <SidebarProvider>
        <PlaysClient
          {...playsPageProps}
          summary={summary}
          plays={{ items: [{ ...december, milestones: ["first", "best"] }], nextCursor: null, total: 1 }}
          games={[]}
          currentUser={{ id: "u", name: null, email: "a@b.c", role: "user" }}
        />
      </SidebarProvider>
    );
    expect(screen.getByText("First play")).toBeInTheDocument();
    expect(screen.getByText("Best score")).toBeInTheDocument();
  });

  it("keeps the chosen view in the URL", () => {
    window.history.replaceState(null, "", "/plays?player=1");
    render(page(null));

    fireEvent.click(screen.getByRole("button", { name: "Timeline" }));

    expect(window.location.search).toBe("?player=1&view=timeline");
  });

  it("lists the timeline newest first and highlights a winner's plays", () => {
    window.history.replaceState(null, "", "/plays?view=timeline");
    const coop = { ...november, outcome: "coop_lost" as const, players: [] };
    render(
      <SidebarProvider>
        <PlaysClient
          {...playsPageProps}
          summary={summary}
          plays={{ items: [december, coop], nextCursor: null, total: 2 }}
          games={[]}
          currentUser={{ id: "u", name: null, email: "a@b.c", role: "user" }}
        />
      </SidebarProvider>
    );

    const spaces = within(screen.getByRole("list", { name: "Plays, newest first" })).getAllByRole("link");
    expect(spaces[0]).toHaveTextContent("Catan");
    expect(spaces[0]).toHaveTextContent("Dec 27, 2026, won by Ann");
    expect(spaces[1]).toHaveTextContent("Nov 7, 2026, Co-op lost");

    const ann = screen.getByRole("button", { name: "Ann 2 wins" });
    fireEvent.click(ann);

    expect(ann).toHaveAttribute("aria-pressed", "true");
    expect(spaces[0]).not.toHaveAttribute("data-dimmed");
    expect(spaces[1]).toHaveAttribute("data-dimmed");
    expect(screen.getByRole("status")).toHaveTextContent("1 of the plays shown");
  });
});
