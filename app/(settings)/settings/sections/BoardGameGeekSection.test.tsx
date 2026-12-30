import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { toast } from "sonner";
import { BoardGameGeekSection } from "./BoardGameGeekSection";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";

vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const game = (id: string, name: string) => ({ id, name, yearPublished: 2020, isExpansion: false });
const status = { collectionId: "main", bggUsername: "alice", total: 5, withoutDetails: 0 };
const found = {
  missing: [game("1", "Azul"), game("2", "Brass")],
  previouslyOwned: [game("3", "Catan")],
  here: 5,
  complete: true,
};
const ADD = "POST /api/collections/main/games/bulk";
const CHECK = "POST /api/collection/import";

const show = (routes: Record<string, Response> = {}) => {
  const fetchMock = stubFetch({
    "GET /api/collection/import": response(status),
    "GET /api/scrape-status": response({ isProcessing: false, pendingCount: 0, recentJobs: [] }),
    [CHECK]: response(found),
    [ADD]: response({ count: 2 }),
    ...routes,
  });
  render(<BoardGameGeekSection />, { wrapper: SidebarProvider });
  /** Bodies sent to "METHOD /url" */
  return (call: string) =>
    fetchMock.mock.calls
      .filter(([url, init]) => `${init?.method ?? "GET"} ${url}` === call)
      .map(([, init]) => JSON.parse(String(init?.body ?? "null")));
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const check = async () => fireEvent.click(await screen.findByRole("button", { name: "Find Missing Games" }));

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
});
afterEach(() => vi.unstubAllGlobals());

describe("BoardGameGeekSection", () => {
  it("asks BoardGameGeek only when told to, for the remembered account", async () => {
    const sent = show();
    expect(await screen.findByLabelText("BoardGameGeek username")).toHaveValue("alice");
    expect(sent(CHECK)).toEqual([]);

    await check();

    expect(await screen.findByText("Azul")).toBeInTheDocument();
    expect(sent(CHECK)).toEqual([{ username: "alice" }]);
    expect(sent(ADD)).toEqual([]);
  });

  it("adds the ticked games: the missing ones, not those marked as sold", async () => {
    const sent = show();
    await check();
    expect(await screen.findByRole("checkbox", { name: /Catan/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /Brass/ }));
    click("Add 1 game");

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("1 game added"));
    expect(sent(ADD)).toEqual([
      expect.objectContaining({
        action: "add",
        games: [{ gameId: "1", name: "Azul", yearPublished: 2020, isExpansion: false }],
      }),
    ]);
    // What was left out stays on offer
    expect(screen.queryByText("Azul")).not.toBeInTheDocument();
    expect(screen.getByText("Brass")).toBeInTheDocument();
  });

  it("ticks and unticks a whole group", async () => {
    show();
    await check();
    const missing = within(await screen.findByRole("group", { name: /Missing here/ }));
    fireEvent.click(missing.getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByRole("button", { name: "Add 0 games" })).toBeDisabled();
    fireEvent.click(missing.getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByRole("button", { name: "Add 2 games" })).toBeEnabled();
  });

  it("sends large imports in parts, and after a failure only the rest", async () => {
    const many = Array.from({ length: 1001 }, (_, i) => game(String(i + 1), `G${i + 1}`));
    let calls = 0;
    const sizes: number[] = [];
    const fetchMock = stubFetch();
    fetchMock.mockImplementation(async (url, init) => {
      if (url.endsWith("/bulk")) {
        sizes.push(JSON.parse(String(init?.body)).games.length);
        return ++calls === 2 ? failure("Busy") : response({ count: 1 });
      }
      if (url === "/api/scrape-status") return response({ pendingCount: 0, recentJobs: [] });
      if (init?.method === "POST") return response({ ...found, missing: many, previouslyOwned: [] });
      return response(status);
    });
    render(<BoardGameGeekSection />, { wrapper: SidebarProvider });
    await check();
    fireEvent.click(await screen.findByRole("button", { name: "Add 1001 games" }));

    expect(await screen.findByText("Busy")).toBeInTheDocument();
    click("Add 1 game");
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(sizes).toEqual([1000, 1, 1]);
  }, 20_000);

  it("drops the result when the account changes", async () => {
    show({ [CHECK]: response(found) });
    await check();
    await screen.findByText("Azul");
    fireEvent.change(screen.getByLabelText("BoardGameGeek username"), { target: { value: "bob" } });
    expect(screen.queryByText("Azul")).not.toBeInTheDocument();
  });

  it("explains a BoardGameGeek failure", async () => {
    show({ [CHECK]: response({ error: "raw", code: "BGG_AUTH" }, 502) });
    await check();
    expect(await screen.findByRole("alert")).toHaveTextContent("BGG_TOKEN");
  });

  it("says when there is nothing to add, and when the list is incomplete", async () => {
    show({ [CHECK]: response({ missing: [], previouslyOwned: [], here: 5, complete: false }) });
    await check();
    expect(await screen.findByText("Nothing to add: all 5 games are here already.")).toBeInTheDocument();
    expect(screen.getByText(/only part of the list/)).toBeInTheDocument();
  });

  it("fetches details only when some are missing", async () => {
    const sent = show({
      "GET /api/collection/import": response({ ...status, withoutDetails: 2 }),
    });
    expect(await screen.findByText("2 of 5 games without details.")).toBeInTheDocument();
    click("Fetch Missing Details");
    await waitFor(() => expect(sent("POST /api/games/scrape-active")).toHaveLength(1));
  });
});
