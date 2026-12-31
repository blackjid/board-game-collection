import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { YearReview } from "@/lib/year-review";

vi.mock("@/lib/year-picture", async (original) => ({
  ...(await original<typeof import("@/lib/year-picture")>()),
  drawYearPicture: vi.fn(async () => new Blob(["x"])),
}));

const stage = vi.hoisted(() => ({ draw: vi.fn(), resize: vi.fn(), easeOff: vi.fn(), dispose: vi.fn() }));
vi.mock("./film/stage", () => ({ setStage: vi.fn(async () => stage) }));

import { setStage } from "./film/stage";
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
  firstDays: ["2026-01-04"],
  monthPlays: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  places: { count: 0, top: [] },
  months: [],
  biggestDay: null,
  streak: null,
  back: null,
  wonTogether: null,
  people: { count: 0, others: [], top: [], together: null, newcomers: [] },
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
          firstDays: ["2026-01-04", "2026-01-09"],
          months: [{ month: 0, game: azul }],
          biggestDay: { day: "2026-08-15", plays: 2, gameIds: ["a"], people: ["Ann", "Bo"], colors: [0, 1] },
          streak: { weeks: 3, from: "2026-01-04", to: "2026-01-20" },
          back: { game: catan, since: 2019 },
          wonTogether: { won: 2, plays: 3 },
          people: {
            count: 9,
            others: [],
            top: [{ id: "p", name: "Ann", color: 0, count: 4, times: 3, games: 2, game: azul }],
            together: { ids: ["p", "q"], names: ["Ann", "Bo"], count: 3, games: [{ id: "a", count: 3 }], colors: [0, 1] },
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

describe("the film", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
    // Asks for less motion: the film opens on its last picture
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => vi.unstubAllGlobals());

  const play = () => {
    render(<YearReviewView review={review()} />);
    fireEvent.click(screen.getByRole("button", { name: "Play 2026 as a film" }));
  };

  it("stands still at its end with less motion, until it is played", async () => {
    play();
    const seek = await screen.findByLabelText("Place in the film");
    const end = Number(seek.getAttribute("max"));
    expect(stage.draw).toHaveBeenLastCalledWith(end);

    fireEvent.click(screen.getByRole("button", { name: "Play again" }));

    expect(stage.draw).toHaveBeenCalledWith(0);
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("is taken down when it is closed", async () => {
    play();
    await screen.findByLabelText("Place in the film");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() => expect(stage.dispose).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says so where it cannot be drawn", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(setStage).mockRejectedValueOnce(new Error("No WebGL"));
    play();

    expect(await screen.findByText(/could not draw the film/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pause" })).not.toBeInTheDocument();
  });
});
