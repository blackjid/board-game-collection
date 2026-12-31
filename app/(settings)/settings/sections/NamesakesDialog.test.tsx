import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
import { PlayersSection } from "./PlayersSection";

const player = (id: string, displayName: string, firstName: string | null, lastName: string | null, day: number) => ({
  id, displayName, firstName, lastName, userId: null, playCount: 2, createdAt: `2026-01-0${day}T00:00:00Z`,
});
const ruiz = player("a", "Ana", "Ana", "Ruiz", 1);
const ana = player("b", "ana", null, null, 2);
const third = player("c", "Ana", null, null, 3);
const nora = player("n", "Nora", null, null, 4);

const show = (players: unknown[], routes = {}) => {
  const fetchMock = stubFetch({ "GET /api/players": response({ players }), ...routes });
  render(<PlayersSection />, { wrapper: SidebarProvider });
  return fetchMock;
};
const patches = (mock: ReturnType<typeof stubFetch>) =>
  mock.mock.calls
    .filter(([, init]) => init?.method === "PATCH")
    .map(([url, init]) => [url, JSON.parse(String(init?.body))]);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });

beforeEach(() => stubBrowser());
afterEach(() => vi.unstubAllGlobals());

describe("players with the same name", () => {
  it("are not mentioned once their full names tell them apart", async () => {
    show([ruiz, { ...ana, firstName: "Ana", lastName: "Soto" }, nora]);
    await screen.findByText("Nora");
    expect(screen.queryByRole("button", { name: "Name them" })).toBeNull();
  });

  it("shows the name as it is typed, and saves only who changed", async () => {
    const fetchMock = show([nora, third, ana, ruiz]);

    fireEvent.click(await screen.findByRole("button", { name: "Name them" }));
    const dialog = screen.getByRole("dialog");
    expect(screen.getByText("3 players are called Ana")).toBeInTheDocument();
    expect(within(dialog).getAllByText(/Shown as/).map((el) => el.textContent)).toEqual([
      "Shown as Ana Ruiz", "Shown as ana (1)", "Shown as Ana (2)",
    ]);
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();

    type("Last name of ana (1)", " Soto ");
    expect(within(dialog).getAllByText(/Shown as/)[1]).toHaveTextContent("Shown as Soto");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(patches(fetchMock)).toEqual([["/api/players/b", { firstName: null, lastName: "Soto" }]]);
  });

  it("stays open with what was typed when a name is not saved", async () => {
    show([ruiz, ana], { "PATCH /api/players/b": failure("Down") });
    fireEvent.click(await screen.findByRole("button", { name: "Name them" }));
    type("First name of ana", "Anita");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Down");
    expect(screen.getByRole("textbox", { name: "First name of ana" })).toHaveValue("Anita");
  });

  it("offers the namesake first to merge into", async () => {
    show([nora, ana, third]);
    fireEvent.click(await screen.findByRole("button", { name: "Name them" }));
    fireEvent.click(screen.getByRole("button", { name: "Merge Ana (2) into…" }));
    fireEvent.click(await screen.findByRole("combobox", { name: "Merge into" }));

    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["ana (1), 2 plays", "Nora, 2 plays"]);
  });
});
