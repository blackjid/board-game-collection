import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { toast } from "sonner";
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
  await click("Surprise Me!");
}

async function deal() {
  await click(/Let's Find Out/);
  await answer();
  await click(/Base games only/);
}

const picked = () => screen.queryByText("Tonight you're playing...");

describe("Picker", () => {
  it("lets every wizard screen scroll", async () => {
    await open();
    const scroller = () => screen.getByRole("heading", { level: 1 }).closest("[data-allow-scroll]");

    expect(scroller()).toHaveClass("overflow-y-auto");
    await click(/Let's Find Out/);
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
    await click(/Feeling lucky/);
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

  it("submits the host's name with Enter", async () => {
    await open();
    await click(/Pick Together/);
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
    const error = vi.spyOn(toast, "error");
    await act(async () => {
      render(<Picker />);
    });
    await click(/Pick Together/);
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ana" } });
    await click("Continue");
    await answer();
    await click(/Base games only/);

    expect(error).toHaveBeenCalledWith("No games match these filters");
    expect(posted(fetchMock)).toEqual([]);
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
    expect(screen.getByTitle("Exit to list")).toHaveAttribute("href", "/lists/party?token=tok");

    await click(/Feeling lucky/);
    expect(posted(fetchMock)[0].shareToken).toBe("tok");
  });

  it("creates a group session and remembers the host", async () => {
    const fetchMock = await open({ slug: "party", token: "tok" });
    await click(/Pick Together/);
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
    await click(/Feeling lucky/);
    expect(screen.getByRole("heading", { name: "Game 1" })).toBeInTheDocument();
    expect(posted(fetchMock)[0].gameIds).toEqual(["1"]);
  });

  it("includes the other lists from the start when nothing is owned", async () => {
    stubFetch({ "GET /api/pick": response({ games: [game("2", { owned: false })] }) });
    await act(async () => {
      render(<Picker />);
    });

    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByRole("button", { name: /Let's Find Out/ })).toBeEnabled();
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
      await click(/Let's Find Out/);
      for (const name of ["Any number", "Any age", "Any duration"]) await click(name);
    };
    const toggle = () =>
      act(async () => {
        fireEvent.click(screen.getByRole("switch"));
      });

    await toggle();
    await toMood();
    await click("Party");
    for (let i = 0; i < 4; i++) await click("Back");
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
});
