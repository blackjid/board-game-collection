import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { LogPlayDialog } from "@/components/LogPlayDialog";
import { response, stubFetch } from "@/test/http";
import type { PlayDefaults } from "@/types/play";

const person = (name: string, playerId: string) => ({ name, playerId, isGuest: false });
const [ann, bob, cat] = [person("Ann", "1"), person("Bob", "2"), person("Cat", "3")];

function open(defaults: Partial<PlayDefaults> = {}) {
  const fetchMock = stubFetch({
    "GET /api/plays/defaults": response({
      recentPlayers: [ann, bob, cat],
      lastGroup: [ann, bob],
      lastLocation: null,
      sessionPlayers: [],
      loggedGameIds: [],
      ...defaults,
    }),
    "GET /api/locations": response({ locations: [] }),
    "GET /api/players": response({ players: [] }),
    "POST /api/plays": response({ play: { id: "p" } }),
  });
  const onOpenChange = vi.fn();
  render(<LogPlayDialog open onOpenChange={onOpenChange} gameId="g" gameName="Azul" />);
  const saved = () =>
    fetchMock.mock.calls
      .filter(([url, init]) => url === "/api/plays" && init?.method === "POST")
      .map(([, init]) => JSON.parse(String(init?.body)));
  return { onOpenChange, saved };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const chip = (name: string) => screen.findByRole("button", { name });

describe("the play form on a phone", () => {
  beforeEach(() => {
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("logs the last group with a winner from the scores", async () => {
    const { saved, onOpenChange } = open();
    fireEvent.click(await chip("Last group: Ann, Bob"));
    expect(button("Ann")).toHaveAttribute("aria-pressed", "true");
    expect(button("Cat")).toHaveAttribute("aria-pressed", "false");

    fireEvent.change(screen.getByLabelText("Score of Ann"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Score of Bob"), { target: { value: "30" } });
    expect(screen.getByText("2 players, Bob won")).toBeInTheDocument();

    click("Log play");
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(saved()[0].players).toMatchObject([
      { name: "Ann", playerId: "1", isWinner: false, score: 12 },
      { name: "Bob", playerId: "2", isWinner: true, score: 30 },
    ]);
  });

  it("takes a person out with a second tap, the last one too", async () => {
    open();
    fireEvent.click(await chip("Cat"));
    expect(screen.getByLabelText("Score of Cat")).toBeInTheDocument();
    click("Cat");
    expect(screen.queryByLabelText("Score of Cat")).toBeNull();
    expect(screen.getByText("Choose at least one player")).toBeInTheDocument();
    expect(button("Log play")).toBeDisabled();
  });

  it("adds a new player and a guest by name", async () => {
    const { saved } = open();
    const add = async (name: string, option: RegExp) => {
      fireEvent.click(await screen.findByRole("combobox", { name: /Add player/ }));
      fireEvent.change(screen.getByPlaceholderText("Search players..."), { target: { value: name } });
      fireEvent.click(await screen.findByRole("option", { name: option }));
    };
    await add("Nora", /Create "Nora"/);
    await add("Zed", /"Zed" as guest/);
    expect(button("Zed Guest")).toHaveAttribute("aria-pressed", "true");
    click("Log play");
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0].players).toMatchObject([
      { name: "Nora", track: true },
      { name: "Zed", track: false },
    ]);
  });

  it("asks which of two namesakes played", async () => {
    const choices = [
      { playerId: "7", name: "Max", label: "Max A.", plays: 3 },
      { playerId: "8", name: "Max", label: "Max B.", plays: 1 },
    ];
    open({ sessionPlayers: [{ name: "Max", playerId: null, isGuest: false, choices }] });
    await screen.findByText("Which Max?");
    click("Log play");
    expect(screen.getByRole("alert")).toHaveTextContent('Choose who "Max" is');
    click(/^Max B\./);
    expect(screen.queryByText("Which Max?")).toBeNull();
    expect(button("Max B.")).toHaveAttribute("aria-pressed", "true");
  });

  it("asks before it drops what was entered, and only then", async () => {
    const { onOpenChange } = open();
    fireEvent.click(await chip("Ann"));
    click("Close");
    const ask = within(await screen.findByRole("alertdialog"));
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(ask.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("closes at once when nothing was entered", async () => {
    const { onOpenChange } = open();
    await chip("Ann");
    click("Close");
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
