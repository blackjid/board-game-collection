// From a picked game, or a past play, to a logged play
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { LogPlayDialog } from "./LogPlayDialog";
import SessionResults from "./SessionResults";
import { Results } from "./picker/Results";
import { PlaysClient } from "@/app/(main)/plays/PlaysClient";
import { Picker } from "./picker/Picker";
import { SignedInContext } from "@/lib/signed-in";
import { response, stubBrowser, stubFetch } from "@/test/http";
import { playsPageProps } from "@/test/factories";
import { SidebarProvider } from "./ui/sidebar";
import type { PickGame } from "@/lib/picker";
import type { PlayDefaults } from "@/types/play";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/GameSelectorDialog", () => ({
  GameSelectorDialog: ({ open, onSelect }: { open: boolean; onSelect: (g: object[]) => void }) =>
    open ? <button onClick={() => onSelect([{ id: "o", name: "Other" }])}>Pick Other</button> : null,
}));
vi.mock("@/components/SiteHeader", () => ({
  SiteHeader: ({ actions }: { actions: React.ReactNode }) => <header>{actions}</header>,
}));

const ann = { name: "Ann", playerId: "1", isGuest: false };
const pili = {
  name: "Pili",
  playerId: null,
  isGuest: false,
  choices: [
    { playerId: "2", name: "Pili", label: "Pili Araya", plays: 3 },
    { playerId: "3", name: "Pili", label: "Pili Bravo", plays: 1 },
  ],
};
const none: PlayDefaults = {
  recentPlayers: [],
  lastGroup: [],
  lastLocation: null,
  sessionPlayers: [],
  loggedGameIds: [],
};
const stub = (defaults: Partial<PlayDefaults> = {}, locations: object[] = []) =>
  stubFetch({
    "GET /api/plays/defaults": response({ ...none, ...defaults }),
    "GET /api/locations": response({ locations }),
  });

const posted = (fetchMock: ReturnType<typeof stubFetch>) =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === "/api/plays" && init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)));
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** "Play again", from the menu of a play on the plays page */
const playAgainOf = (game: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Actions for play of ${game}` }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Play again" }));
};
const open = (props: Partial<React.ComponentProps<typeof LogPlayDialog>> = {}) =>
  render(<LogPlayDialog open onOpenChange={vi.fn()} gameId="g" gameName="Azul" {...props} />);
const rows = () =>
  screen.getAllByRole("combobox").slice(0, -1).map((row) => row.textContent);
const location = () => screen.getAllByRole("combobox").at(-1)!;
const settle = () => act(async () => {});

beforeEach(() => stubBrowser());
afterEach(() => vi.unstubAllGlobals());

describe("prefill in the Log Play dialog", () => {
  it("fills in a session's players and makes the user choose an ambiguous name", async () => {
    const fetchMock = stub({
      sessionPlayers: [ann, pili, { name: "Zoe", playerId: null, isGuest: true }],
    });
    open({ sessionCode: "ABC123" });
    await screen.findByText("Which Pili?");
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain("/api/plays/defaults?sessionCode=ABC123");

    click("Log Play");
    expect(await screen.findByRole("alert")).toHaveTextContent('Choose who "Pili" is');
    expect(posted(fetchMock)).toEqual([]);

    click(/Pili Bravo · 1 play$/);
    click("Log Play");
    await waitFor(() => expect(posted(fetchMock)).toHaveLength(1));
    const [body] = posted(fetchMock);
    expect(body.sessionCode).toBe("ABC123");
    expect(body.players).toEqual([
      { name: "Ann", playerId: "1", isWinner: false, score: null, team: null, track: false },
      { name: "Pili", playerId: "3", isWinner: false, score: null, team: null, track: false },
      { name: "Zoe", isWinner: false, score: null, team: null, track: false },
    ]);
    expect(body.playedAt).toBe(new Date(new Date().setHours(12, 0, 0, 0)).toISOString());
  });

  it("adds a recent player with one tap, or the whole last group", async () => {
    stub({
      recentPlayers: [ann, { name: "Bob", playerId: "4", isGuest: false }],
      lastGroup: [ann, { name: "Zoe", playerId: null, isGuest: true }],
    });
    open();
    await screen.findByRole("button", { name: "Bob" });

    click("Bob");
    expect(rows()).toEqual(["Bob"]); // took the empty row
    click("Ann");
    expect(rows()).toEqual(["Bob", "Ann"]);
    expect(screen.queryByRole("button", { name: "Ann" })).toBeNull();

    click("Same group as last time");
    expect(rows()).toEqual(["Bob", "Ann", "ZoeGuest"]);
  });

  it("will not log a game twice from a session", async () => {
    stub({ sessionPlayers: [ann], loggedGameIds: ["g"] });
    open({ sessionCode: "ABC123" });
    expect(await screen.findByRole("status")).toHaveTextContent("already logged");
    expect(screen.getByRole("button", { name: "Log Play" })).toBeDisabled();
  });

  it("submits with Enter, as a form", async () => {
    const fetchMock = stub({ lastGroup: [ann] });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Same group as last time" }));
    fireEvent.submit(screen.getByLabelText("Notes (optional)").closest("form")!);
    await waitFor(() => expect(posted(fetchMock)).toHaveLength(1));
  });
});

describe("the default location", () => {
  const home = { id: "h", name: "Home", latitude: 1, longitude: 1 };
  const getCurrentPosition = vi.fn();
  const lastLocation = { location: "Club", savedLocationId: null };
  const arrive = () =>
    act(() => getCurrentPosition.mock.calls[0][0]({ coords: { latitude: 1, longitude: 1 } }));

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });
  });

  it("is the last play's, until a saved location is detected nearby", async () => {
    stub({ lastLocation }, [home]);
    open();
    await settle();
    expect(location()).toHaveTextContent("Club");

    await arrive();
    expect(location()).toHaveTextContent("Home");
  });

  it("never replaces a location the user typed", async () => {
    stub({ lastLocation }, [home]);
    open();
    await settle();
    fireEvent.click(location());
    fireEvent.change(screen.getByPlaceholderText("Enter location name..."), {
      target: { value: "Park" },
    });
    await arrive();
    // Base UI also mirrors the value into a hidden input
    expect(screen.getByPlaceholderText("Enter location name...")).toHaveValue("Park");
  });

  it("is the past play's when playing again, whatever is detected", async () => {
    stub({ lastLocation }, [home]);
    open({ prefill: { players: [ann], location: "Cafe", savedLocationId: null, expansions: [] } });
    await settle();
    expect(location()).toHaveTextContent("Cafe");
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
});

describe("play again", () => {
  it("opens with the same game, players and location, today and with no winner", async () => {
    const fetchMock = stub({ lastLocation: { location: "Club", savedLocationId: null } });
    const play = {
      id: "p",
      gameId: "g",
      loggedById: "other",
      playedAt: "2020-01-01T12:00:00Z",
      location: "Cafe",
      savedLocationId: null,
      duration: 30,
      notes: "Close one",
      outcome: null,
      players: [
        { id: "x", name: "Pili", label: "Pili Bravo", playerId: "3", isWinner: true, score: null, team: null },
        { id: "y", name: "Zoe", playerId: null, isWinner: false, score: null, team: null },
      ],
      expansionsUsed: [],
      game: { id: "g", name: "Azul", thumbnail: null },
    };
    render(
      <PlaysClient
        {...playsPageProps}
        plays={{ items: [play], total: 1, nextCursor: null }}
        games={[]}
        currentUser={{ id: "u", name: null, email: "a@b.c", role: "user" }}
      />,
      { wrapper: SidebarProvider }
    );

    playAgainOf("Azul");
    await settle();
    expect(screen.getByText("Log Play - Azul")).toBeInTheDocument();
    expect(rows()).toEqual(["Pili Bravo", "ZoeGuest"]);
    click("Log Play");

    await waitFor(() => expect(posted(fetchMock)).toHaveLength(1));
    const [body] = posted(fetchMock);
    expect(body).toMatchObject({ gameId: "g", location: "Cafe" });
    expect(body.notes).toBeUndefined();
    expect(body.duration).toBeUndefined();
    expect(new Date(body.playedAt).toDateString()).toBe(new Date().toDateString());
    expect(body.players).toEqual([
      { name: "Pili", playerId: "3", isWinner: false, score: null, team: null, track: false },
      { name: "Zoe", isWinner: false, score: null, team: null, track: false },
    ]);
  });
});

describe("Log this play", () => {
  const game = { id: "g", name: "Azul", categories: [], mechanics: [] } as unknown as PickGame;
  const result = {
    id: "g",
    name: "Azul",
    image: null,
    rating: null,
    likes: 2,
    picks: 0,
    skips: 0,
    likedBy: ["Ann"],
    pickedBy: [],
    isUnanimous: true,
  };
  const results = (
    <SessionResults
      sessionCode="ABC123"
      players={[]}
      voterCount={2}
      unanimousMatches={[result]}
      rankedResults={[{ ...result, id: "r", name: "Root", isUnanimous: false }]}
      onClose={vi.fn()}
    />
  );
  const signedIn = (ui: React.ReactNode) =>
    render(<SignedInContext.Provider value>{ui}</SignedInContext.Provider>);

  it("is not offered to visitors, who ask for nothing about players", async () => {
    const fetchMock = stub();
    render(
      <>
        <Results game={game} onDone={vi.fn()} />
        {results}
      </>
    );
    await settle();
    expect(screen.queryByRole("button", { name: /log/i })).toBeNull();
    expect(screen.getByRole("button", { name: /let's play/i })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("opens the dialog from a solo pick and then says it is logged", async () => {
    stub({ lastGroup: [ann] });
    signedIn(<Results game={game} onDone={vi.fn()} />);

    click("Log this play");
    fireEvent.click(await screen.findByRole("button", { name: "Same group as last time" }));
    click("Log Play");

    expect(await screen.findByRole("button", { name: "Play logged" })).toBeDisabled();
    expect(router.refresh).toHaveBeenCalled();
  });

  it("is offered on each group result, except for games already logged", async () => {
    stub({ loggedGameIds: ["g"] });
    signedIn(results);

    expect(await screen.findByRole("button", { name: "Play logged" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Log this play: Root" })).toBeEnabled();
  });
});

// ============================================================================
// Answers that arrive late
// ============================================================================

/** Fetch that answers each URL only when the test says so */
function deferredFetch() {
  const waiting = new Map<string, (body: object) => void>();
  const fetchMock = vi.fn(
    (url: string) =>
      new Promise<Response>((resolve) => waiting.set(url, (body) => resolve(response(body))))
  );
  vi.stubGlobal("fetch", fetchMock);
  const answer = (url: string, body: object) => act(async () => waiting.get(url)!(body));
  return { fetchMock, answer };
}

const type = (row: number, name: string) => {
  fireEvent.click(screen.getAllByRole("combobox")[row]);
  fireEvent.change(screen.getByPlaceholderText("Search players..."), { target: { value: name } });
  fireEvent.keyDown(screen.getByPlaceholderText("Search players..."), { key: "Escape" });
};
const typeLocation = (name: string) => {
  fireEvent.click(location());
  fireEvent.change(screen.getByPlaceholderText("Enter location name..."), {
    target: { value: name },
  });
  fireEvent.keyDown(screen.getByPlaceholderText("Enter location name..."), { key: "Escape" });
};

const past = (id: string, gameName: string, extra: object = {}) => ({
  id,
  gameId: id,
  loggedById: "u",
  playedAt: "2020-01-01T12:00:00Z",
  location: null,
  savedLocationId: null,
  duration: null,
  notes: null,
  outcome: null,
  players: [{ id: `p${id}`, name: "Zoe", playerId: null, isWinner: false, score: null, team: null }],
  expansionsUsed: [] as { id: string; name: string; thumbnail: null }[],
  game: { id, name: gameName, thumbnail: null },
  ...extra,
});
const playsPage = (...items: ReturnType<typeof past>[]) => (
  <SidebarProvider>
    <PlaysClient
      {...playsPageProps}
      plays={{ items, total: items.length, nextCursor: null }}
      games={[]}
      currentUser={{ id: "u", name: null, email: "a@b.c", role: "user" }}
    />
  </SidebarProvider>
);
const expansionsOf = (id: string, name: string) => ({
  game: { expansions: [{ id, name, thumbnail: null, inCollection: true }] },
});

describe("late answers", () => {
  const defaultsUrl = "/api/plays/defaults";

  it("adds session players to a name typed before they arrived", async () => {
    const { answer } = deferredFetch();
    open({ sessionCode: "ABC123" });
    type(0, "Max");
    await answer(`${defaultsUrl}?sessionCode=ABC123`, {
      ...none,
      sessionPlayers: [ann, { name: "max", playerId: null, isGuest: true }],
    });
    expect(screen.getAllByRole("combobox").slice(0, -1).map((r) => r.textContent)).toEqual([
      "Max",
      "Ann",
    ]);
  });

  it("does not default over a location typed before", async () => {
    const { answer } = deferredFetch();
    open();
    typeLocation("Park");
    await answer(defaultsUrl, { ...none, lastLocation: { location: "Club", savedLocationId: null } });
    expect(location()).toHaveTextContent("Park");
  });

  it.each([true, false])(
    "prefers a detected or tapped location to a default (tapped: %s)",
    async (tapped) => {
      const getCurrentPosition = vi.fn();
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: { getCurrentPosition },
      });
      const { answer } = deferredFetch();
      open();
      await answer("/api/locations", {
        locations: [{ id: "h", name: "Home", latitude: 1, longitude: 1 }],
      });
      if (tapped) fireEvent.click(screen.getByTitle("Use current location"));
      const found = () =>
        act(async () =>
          getCurrentPosition.mock.calls.at(-1)![0]({ coords: { latitude: 1, longitude: 1 } })
        );
      const late = () =>
        answer(defaultsUrl, { ...none, lastLocation: { location: "Club", savedLocationId: null } });
      // A tap wins whichever answers first; detection here answers before the default
      if (tapped) {
        await late();
        await found();
      } else {
        await found();
        await late();
      }
      expect(location()).toHaveTextContent("Home");
    }
  );

  it("shows the expansions of the play now open, whichever answers last", async () => {
    const { answer } = deferredFetch();
    render(playsPage(past("a", "Azul"), past("b", "Root")));

    playAgainOf("Azul");
    click("Cancel");
    playAgainOf("Root");
    await answer("/api/games/b", expansionsOf("rx", "Riverfolk"));
    await answer("/api/games/a", expansionsOf("ax", "Azul Extra"));

    expect(screen.getByText("Riverfolk")).toBeInTheDocument();
    expect(screen.queryByText("Azul Extra")).toBeNull();
  });
});

describe("the plays page", () => {
  it("leaves the default location out when the played again play had none", async () => {
    stub({ lastLocation: { location: "Club", savedLocationId: null } });
    render(playsPage(past("a", "Azul")));
    playAgainOf("Azul");
    await settle();
    expect(location()).toHaveTextContent("Select or enter location...");
  });

  it("forgets the past play when another game is chosen", async () => {
    stub();
    render(playsPage(past("a", "Azul")));
    playAgainOf("Azul");
    await settle();
    click("Cancel");
    click("Log a play");
    click("Pick Other");
    await settle();
    expect(screen.getByText("Log Play - Other")).toBeInTheDocument();
    expect(rows()).toEqual(["Player 1 name"]);
  });

  it("plays again with the expansions of that play, even one that left the collection", async () => {
    const fetchMock = stub();
    render(
      playsPage(past("a", "Azul", { expansionsUsed: [{ id: "x", name: "Sold", thumbnail: null }] }))
    );
    playAgainOf("Azul");
    await settle();
    expect(screen.getByRole("checkbox", { name: /Sold/ })).toBeChecked();
    fireEvent.click(screen.getAllByRole("button", { name: "Log Play" }).at(-1)!);
    await waitFor(() => expect(posted(fetchMock)).toHaveLength(1));
    expect(posted(fetchMock)[0].expansionIds).toEqual(["x"]);
  });
});

describe("the form", () => {
  it("keeps what was entered when adding the last group", async () => {
    stub({ lastGroup: [ann, { name: "Zoe", playerId: null, isGuest: true }] });
    open();
    await screen.findByRole("button", { name: "Same group as last time" });
    type(0, "zoe ");
    fireEvent.click(screen.getByTitle("Mark as winner"));
    click("Add Player");
    type(1, "Max");
    click("Add Player");

    click("Same group as last time");

    expect(rows()).toEqual(["zoe ", "Max", "Ann"]);
    expect(screen.getAllByTitle("Winner")).toHaveLength(1);
  });

  it("does not submit on Enter in the expansion filter", async () => {
    stub();
    const expansions = ["a", "b", "c", "d"].map((id) => ({ id, name: id, thumbnail: null }));
    open({ availableExpansions: expansions });
    // jsdom does not submit on Enter itself; the browser does unless prevented
    expect(fireEvent.keyDown(screen.getByPlaceholderText("Filter expansions..."), { key: "Enter" })).toBe(false);
  });
});

describe("the picker's scroll lock", () => {
  it("lets dialogs and popovers scroll, and nothing else", () => {
    stubFetch();
    window.scrollTo = vi.fn();
    render(<Picker />);
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    const inside = dialog.appendChild(document.createElement("p"));
    const move = (target: Element) => fireEvent.touchMove(target, { touches: [{}] });

    expect(move(inside)).toBe(true);
    expect(move(document.body)).toBe(false);
    dialog.remove();
  });
});
