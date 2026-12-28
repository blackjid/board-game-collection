import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
import { Picker } from "./Picker";

const game = (id: string, over = {}) => ({
  id,
  name: `Game ${id}`,
  image: null,
  minPlayers: 1,
  maxPlayers: 8,
  categories: [],
  mechanics: [],
  isExpansion: false,
  ...over,
});
const games = [game("1"), game("2"), game("3")];

beforeEach(() => {
  stubBrowser();
  window.scrollTo = () => {};
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

const click = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const press = (key: string, target: Element | Window = window) =>
  act(async () => {
    fireEvent.keyDown(target, { key });
  });

async function open(list?: { slug: string; token: string | null }) {
  const fetchMock = stubFetch({
    "GET /api/pick": response({ games, collectionName: "Home" }),
    "GET /api/lists/party/pick": response({ games, collectionName: "Party" }),
    "POST /api/pick/sessions": response({ session: { code: "ABC123" }, playerId: "p1" }),
  });
  await act(async () => {
    render(<Picker list={list} />);
  });
  return fetchMock;
}

const posted = (fetchMock: ReturnType<typeof stubFetch>) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(init!.body as string));

/** From "players" to the last question */
async function answer() {
  await click("Any number");
  await click("Any age");
  await click("Any duration");
  await click("Any weight");
  await click("Surprise Me!");
}

async function deal() {
  await click(/Pick for the table/);
  await answer();
  await click(/Base games only/);
}

const picked = () => screen.queryByText("Tonight you're playing...");

describe("Picker", () => {
  it("puts the covers behind the first question only, unannounced", async () => {
    stubFetch({ "GET /api/pick": response({ games: [game("1", { image: "/a.png" }), game("2")] }) });
    const { container } = render(<Picker />);
    await act(async () => {});
    const covers = () => container.querySelectorAll("[aria-hidden=true] img");

    expect(covers().length).toBeGreaterThan(0);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await click(/Pick for the table/);
    expect(covers()).toHaveLength(0);
  });

  it("lets every wizard screen scroll", async () => {
    await open();
    const scroller = () => screen.getByRole("heading", { level: 1 }).closest("[data-allow-scroll]");

    expect(scroller()).toHaveClass("overflow-y-auto");
    await click(/Pick for the table/);
    expect(scroller()).toHaveClass("overflow-y-auto");
  });

  it("keeps the deck and the maybe pile on Back from the picked game", async () => {
    await open();
    await deal();
    await click("Maybe");
    await click("Pick this one");
    expect(picked()).toBeInTheDocument();

    await click("Back");

    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(screen.getByText("1 maybe")).toBeInTheDocument();
  });

  it("goes back to the start from a lucky pick", async () => {
    await open();
    await click(/Surprise me/);
    await click("Back");

    expect(screen.getByText("What should we play tonight?")).toBeInTheDocument();
  });

  it("leaves Space and Enter to a focused button", async () => {
    await open();
    await deal();

    for (const key of [" ", "Enter"]) {
      await press(key, screen.getByRole("button", { name: "Nope" }));
    }
    expect(picked()).not.toBeInTheDocument();
    expect(screen.getByText("1 / 3")).toBeInTheDocument();

    await press(" ");
    expect(picked()).toBeInTheDocument();
  });

  it("votes once for a held key", async () => {
    await open();
    await deal();
    await press("ArrowRight");
    await act(async () => {
      fireEvent.keyDown(window, { key: "ArrowRight", repeat: true });
    });

    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    const nope = screen.getByRole("button", { name: "Nope" });
    expect(fireEvent.keyDown(nope, { key: "Enter", repeat: true })).toBe(false);
  });

  it("moves focus to the deck on the way back, so Space cannot leave it", async () => {
    await open();
    await deal();
    await press(" ");
    screen.getByRole("button", { name: "Back" }).focus();
    await click("Back");

    expect(screen.getByRole("button", { name: "Back" })).not.toHaveFocus();
    await press(" ", document.activeElement!);
    expect(picked()).toBeInTheDocument();
  });

  it("lets the arrows through a focused button, but not through the switch", async () => {
    await open();
    await deal();

    await press("ArrowRight", screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("2 / 3")).toBeInTheDocument();

    const toggle = document.body.appendChild(document.createElement("button"));
    toggle.setAttribute("role", "switch");
    await press("ArrowRight", toggle);
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    toggle.remove();
  });

  it("does not take focus when a vote button is clicked", async () => {
    await open();
    await deal();

    // false: the default action of mousedown, focusing, was prevented
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Nope" }))).toBe(false);
  });

  it("cancels the name step without going on", async () => {
    await open();
    await click(/Everyone picks on their phone/);
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ana" } });
    await click("Cancel");

    expect(screen.getByRole("button", { name: "Pick for the table" })).toBeInTheDocument();
    expect(screen.queryByText("How many players?")).not.toBeInTheDocument();
  });

  it("focuses each new question, not the first screen", async () => {
    await open();
    const heading = () => screen.getByRole("heading", { level: 1 });
    expect(heading()).not.toHaveFocus();

    await click(/Pick for the table/);
    expect(heading()).toHaveFocus();
    await click("Back");
    expect(heading()).toHaveFocus();
  });

  it("submits the host's name with Enter", async () => {
    await open();
    await click(/Everyone picks on their phone/);
    const input = screen.getByPlaceholderText("Your name");
    fireEvent.change(input, { target: { value: "Ana" } });
    await act(async () => {
      fireEvent.submit(input.closest("form")!);
    });

    expect(screen.getByText("How many players?")).toBeInTheDocument();
  });

  it("does not ask the server for a session with no games", async () => {
    const fetchMock = stubFetch({
      "GET /api/pick": response({ games: [game("1", { isExpansion: true })] }),
    });
    await act(async () => {
      render(<Picker />);
    });
    await click(/Everyone picks on their phone/);
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ana" } });
    await click("Continue");
    await answer();
    await click(/Base games only/);

    expect(screen.getByText("No matches found")).toBeInTheDocument();
    expect(screen.getByText("Filters: Base games only")).toBeInTheDocument();
    expect(posted(fetchMock)).toEqual([]);
  });

  const polled = { playerCounts: { best: ["2"], recommended: ["2", "4"] } };

  it.each([/Pick for the table/, /Everyone picks on their phone/])(
    "offers to drop best only when it leaves nothing (%s)",
    async (mode) => {
      const fetchMock = stubFetch({
        "GET /api/pick": response({ games: [game("1", polled), game("2")] }),
        "POST /api/pick/sessions": response({ session: { code: "ABC123" }, playerId: "p1" }),
      });
      await act(async () => {
        render(<Picker />);
      });
      await click(mode);
      const together = String(mode).includes("phone");
      if (together) {
        fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ana" } });
        await click("Continue");
      }
      await act(async () => {
        fireEvent.click(screen.getByRole("switch", { name: "Only games best with that many" }));
      });
      for (const name of ["4", "Any age", "Any duration", "Any weight"]) await click(name);
      await click("Surprise Me!");
      await click(/Base games only/);

      expect(screen.getByText("Filters: 4 players, Best with 4, Base games only")).toBeInTheDocument();
      expect(screen.getByText("Best with 4")).toBeInTheDocument();
      await click("Turn off best only");

      if (together) {
        expect(posted(fetchMock)[0].filters.bestOnly).toBe(false);
        expect(posted(fetchMock)[0].gameIds.sort()).toEqual(["1", "2"]);
      } else {
        expect(screen.getByText("1 / 2")).toBeInTheDocument();
      }
    }
  );

  it("hides best only without poll data", async () => {
    await open();
    await click(/Pick for the table/);
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("forgets best only on Start Over", async () => {
    stubFetch({ "GET /api/pick": response({ games: [game("1", polled)] }) });
    await act(async () => {
      render(<Picker />);
    });
    await click(/Pick for the table/);
    await act(async () => {
      fireEvent.click(screen.getByRole("switch"));
    });
    for (const name of ["4", "Any age", "Any duration", "Any weight"]) await click(name);
    await click("Surprise Me!");
    await click(/Base games only/);
    await click("Start Over");
    await click(/Pick for the table/);

    expect(screen.getByRole("switch")).not.toBeChecked();
  });

  it("deals more games, none seen before", async () => {
    stubFetch({
      "GET /api/pick": response({ games: Array.from({ length: 23 }, (_, i) => game(String(i))) }),
    });
    await act(async () => {
      render(<Picker />);
    });
    await deal();
    const seen = new Set<string>();
    const passAll = async (count: number) => {
      for (let i = 0; i < count; i++) {
        seen.add(screen.getAllByRole("heading", { level: 2 })[0].textContent!);
        await press("ArrowLeft");
      }
    };
    await passAll(20);
    await click("Deal more");
    expect(screen.getByText("21 / 23")).toBeInTheDocument();
    await passAll(3);

    expect(seen.size).toBe(23);
    expect(screen.queryByRole("button", { name: "Deal more" })).not.toBeInTheDocument();
  });

  it("saves a solo pick with the deck it came from", async () => {
    const fetchMock = await open();
    await deal();
    await press("ArrowUp");

    expect(posted(fetchMock)).toEqual([
      expect.objectContaining({ type: "solo", winnerGameId: expect.any(String) }),
    ]);
    expect(posted(fetchMock)[0].gameIds.sort()).toEqual(["1", "2", "3"]);
  });

  it("saves a pick from the maybe pile", async () => {
    const fetchMock = await open({ slug: "party", token: null });
    await deal();
    await click("Maybe");
    await click(/Pick one!/);

    expect(posted(fetchMock)).toHaveLength(1);
  });

  it("reads a shared list with its token and keeps it on the way out", async () => {
    const fetchMock = await open({ slug: "party", token: "tok" });

    expect(fetchMock).toHaveBeenCalledWith("/api/lists/party/pick?token=tok");
    expect(screen.getByText("Pick from Party")).toBeInTheDocument();
    expect(screen.getByTitle("Exit the picker")).toHaveAttribute("href", "/lists/party?token=tok");

    await click(/Surprise me/);
    expect(posted(fetchMock)[0].shareToken).toBe("tok");
  });

  it("creates a group session and remembers the host", async () => {
    const fetchMock = await open({ slug: "party", token: "tok" });
    await click(/Everyone picks on their phone/);
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ana" } });
    await click("Continue");
    await answer();
    await click(/Base games only/);

    expect(posted(fetchMock)).toEqual([
      expect.objectContaining({ hostName: "Ana", type: "collaborative", shareToken: "tok" }),
    ]);
    expect(JSON.parse(sessionStorage.getItem("player_ABC123")!)).toMatchObject({
      playerId: "p1",
      isHost: true,
    });
  });

  it("offers only owned games until asked for the others", async () => {
    const fetchMock = stubFetch({
      "GET /api/pick": response({
        games: [game("1", { owned: true }), game("2", { owned: false })],
      }),
    });
    await act(async () => {
      render(<Picker />);
    });
    expect(screen.getByText(/Choose from 1 games/)).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: /other lists \(1\)/ }));
    });
    expect(screen.getByText("Choose from 2 games across all lists")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("switch"));
    });
    await click(/Surprise me/);
    expect(screen.getByRole("heading", { name: "Game 1" })).toBeInTheDocument();
    expect(posted(fetchMock)[0].gameIds).toEqual(["1"]);
  });

  it("includes the other lists from the start when nothing is owned", async () => {
    stubFetch({ "GET /api/pick": response({ games: [game("2", { owned: false })] }) });
    await act(async () => {
      render(<Picker />);
    });

    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByRole("button", { name: /Pick for the table/ })).toBeEnabled();
  });

  it("forgets the chosen mood when the set of games changes", async () => {
    stubFetch({
      "GET /api/pick": response({
        games: [
          game("1", { owned: true, categories: ["Family"] }),
          game("2", { owned: false, categories: ["Party"] }),
        ],
      }),
    });
    await act(async () => {
      render(<Picker />);
    });
    const toMood = async () => {
      await click(/Pick for the table/);
      for (const name of ["Any number", "Any age", "Any duration", "Any weight"]) await click(name);
    };
    const toggle = () =>
      act(async () => {
        fireEvent.click(screen.getByRole("switch"));
      });

    await toggle();
    await toMood();
    await click("Party");
    for (let i = 0; i < 5; i++) await click("Back");
    await toggle();
    await toMood();

    expect(screen.getByRole("button", { name: "Surprise Me!" })).toBeInTheDocument();
  });

  it("says when a list does not exist", async () => {
    stubFetch({ "GET /api/lists/gone/pick": failure("Not found", 404) });
    await act(async () => {
      render(<Picker list={{ slug: "gone", token: null }} />);
    });

    expect(screen.getByText("List Not Found")).toBeInTheDocument();
  });

  it("asks for a weight, skippable, and can narrow to best-at-N", async () => {
    stubFetch({
      "GET /api/pick": response({
        games: [
          game("1", { weight: 1.5, playerCounts: { best: ["4"], recommended: ["4"] } }),
          game("2", { weight: 3.5, playerCounts: { best: ["4"], recommended: ["4"] } }),
          game("3", { weight: 1.5 }),
        ],
      }),
    });
    await act(async () => {
      render(<Picker />);
    });
    await click(/Pick for the table/);
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Only games best with that many" }));
    });
    for (const name of ["4", "Any age", "Up to 60 min", /^Light/]) await click(name);
    await click("Surprise Me!");
    await click(/Base games only/);

    expect(screen.getByRole("heading", { name: "Game 1" })).toBeInTheDocument();
    expect(screen.getByText("1 matches")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Why this game" })).toHaveTextContent("Best with 4");
  });

  it("deals at most 20 cards and says how many matched", async () => {
    stubFetch({
      "GET /api/pick": response({ games: Array.from({ length: 26 }, (_, i) => game(String(i))) }),
    });
    await act(async () => {
      render(<Picker />);
    });
    await deal();

    expect(screen.getByText("20 of 26 matches")).toBeInTheDocument();
    expect(screen.getByText("1 / 20")).toBeInTheDocument();
  });
});
