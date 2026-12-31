import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { YearReview } from "@/lib/year-review";

vi.mock("@/lib/year-picture", async (original) => ({
  ...(await original<typeof import("@/lib/year-picture")>()),
  drawYearPicture: vi.fn(async () => new Blob(["x"])),
}));

import { drawYearPicture } from "@/lib/year-picture";
import { ShareYear } from "./ShareYear";
import { YearReviewView } from "./YearReviewView";

const azul = { id: "a", name: "Azul", image: null, count: 3 };
const catan = { id: "c", name: "Catan", image: null, count: 1 };

const review = (overrides: Partial<YearReview> = {}): YearReview => ({
  year: 2026,
  plays: 1,
  days: 1,
  more: null,
  games: [catan],
  order: ["c"],
  months: [],
  biggestDay: null,
  streak: null,
  back: null,
  wonTogether: null,
  people: { count: 0, top: [], together: null, newcomers: [] },
  newGames: [],
  newLists: [],
  ...overrides,
});

const headings = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

describe("YearReviewView", () => {
  it("leaves out what a year with one play has nothing for", () => {
    render(<YearReviewView review={review()} />);

    expect(screen.getByText("1 play of 1 game")).toBeInTheDocument();
    expect(headings()).toEqual(["Catan", "The year on a shelf"]);
    expect(screen.queryByText("Most played")).not.toBeInTheDocument();
  });

  it("shows every part there is something for", () => {
    render(
      <YearReviewView
        review={review({
          plays: 4,
          days: 3,
          more: 2,
          games: [azul, catan],
          order: ["c", "a"],
          months: [{ month: 0, game: azul }],
          biggestDay: { day: "2026-08-15", plays: 2, gameIds: ["a"], people: ["Ann", "Bo"] },
          streak: { weeks: 3, from: "2026-01-04", to: "2026-01-20" },
          back: { game: catan, since: 2019 },
          wonTogether: { won: 2, plays: 3 },
          people: {
            count: 9,
            top: [{ id: "p", name: "Ann", count: 4, times: 3, game: azul }],
            together: { ids: ["p", "q"], names: ["Ann", "Bo"], count: 3 },
            newcomers: ["Bo"],
          },
          newGames: [azul, { ...catan, count: 0 }],
          newLists: [{ name: "Trip", href: "/lists/trip" }],
        })}
      />
    );

    expect(headings()).toEqual([
      "Azul", "The year on a shelf", "The game of each month", "Moments", "Around the table", "New in the collection", "New lists",
    ]);
    expect(screen.getByText("On 3 days. 2 more than in 2025.")).toBeInTheDocument();
    expect(screen.getByText("Saturday, August 15, with Ann and Bo")).toBeInTheDocument();
    expect(screen.getByText("A play every week, January 4 to January 20")).toBeInTheDocument();
    expect(screen.getByText("First play since 2019")).toBeInTheDocument();
    expect(screen.getByText("9 people")).toBeInTheDocument();
    expect(screen.getByText("Bo played for the first time this year.")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 played already")).toBeInTheDocument();
    // In the order they were first played
    expect(screen.getAllByRole("link", { name: /, \d plays?$/ }).map((a) => a.getAttribute("href"))).toEqual(["/game/c", "/game/a"]);
  });
});

describe("ShareYear", () => {
  const share = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => "blob:picture");
    URL.revokeObjectURL = vi.fn();
    Object.assign(navigator, { share, canShare: () => true });
  });
  afterEach(() => {
    Object.assign(navigator, { share: undefined, canShare: undefined });
  });

  const open = () => {
    render(<ShareYear year={2026} plays={4} games={[azul, catan]} order={["c", "a"]} people={["Ann", "Bo"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Share 2026" }));
  };
  const lastFooter = () => vi.mocked(drawYearPicture).mock.lastCall?.[0].footer;

  it("has no names until they are asked for", async () => {
    open();
    await screen.findByRole("img");
    expect(lastFooter()).toBe("Most played: Azul");

    fireEvent.click(screen.getByRole("switch", { name: "Show names" }));
    await waitFor(() => expect(lastFooter()).toBe("With Ann and Bo"));
  });

  it("sends the picture, and closing the share menu is no error", async () => {
    share.mockRejectedValue(new DOMException("", "AbortError"));
    open();
    await screen.findByRole("img");

    fireEvent.click(screen.getByRole("button", { name: "Send picture" }));

    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0].files[0].name).toBe("board-games-2026.png");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers a download where nothing can be sent", async () => {
    Object.assign(navigator, { canShare: undefined });
    open();
    await screen.findByRole("img");

    expect(screen.getByText("Download picture")).toHaveAttribute("download", "board-games-2026.png");
  });
});
