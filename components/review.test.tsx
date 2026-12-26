// Regressions from the BLK-96 review
import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { toast } from "sonner";
import { CollectionSection } from "@/app/(settings)/settings/sections/CollectionSection";
import { PlayersSection } from "@/app/(settings)/settings/sections/PlayersSection";
import { PlayerInput } from "./PlayerInput";
import { LogPlayDialog } from "./LogPlayDialog";
import { useConfirm } from "./useConfirm";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "./ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { HomeClient } from "./HomeClient";
import { SidebarProvider } from "@/components/ui/sidebar";
import { gameData } from "@/test/factories";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }) }));
beforeEach(() => { vi.clearAllMocks(); stubBrowser(); });
afterEach(() => vi.unstubAllGlobals());
const click = (n: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: n }));

it("rolls back only the failed setting", async () => {
  const f = stubFetch();
  let failFirst!: (r: Response) => void;
  f.mockImplementation(async (url, init) => {
    if (init?.method === "PATCH") {
      if (String(init.body).includes("autoScrape")) return new Promise<Response>((r) => { failFirst = r; });
      return response({});
    }
    if (url === "/api/settings") return response({ bggUsername: "me", syncSchedule: "manual", autoScrapeNewGames: false });
    if (url === "/api/scrape-status") return response({ isProcessing: false, pendingCount: 0, recentJobs: [] });
    return response({ lastSync: null, stats: { total: 0, active: 0, scraped: 0, unscrapedActive: 0 } });
  });
  render(<CollectionSection />);
  fireEvent.click(await screen.findByRole("switch"));
  const box = screen.getByRole("combobox");
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: /daily/i }), { key: "Enter" });
  await waitFor(() => expect(box).toHaveTextContent(/daily/i));
  await act(async () => failFirst(failure("x")));
  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  expect(box).toHaveTextContent(/daily/i);
});

it("cannot run a bulk delete twice", async () => {
  const p = (id: string) => ({ id, displayName: id, firstName: null, lastName: null });
  const f = stubFetch(); const pend: ((r: Response) => void)[] = []; const dels: string[] = [];
  const left = ["Ana", "Bo"];
  f.mockImplementation(async (url, init) => {
    if (init?.method === "DELETE") { dels.push(url); return new Promise<Response>((r) => pend.push(r)); }
    return response({ players: left.map(p) });
  });
  render(<PlayersSection />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select all" }));
  const run = async () => {
    fireEvent.keyDown(screen.getByRole("button", { name: /actions/i }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete Selected" }));
    click("Delete");
    await act(async () => {});
  };
  await run();
  const actions = screen.getByRole("button", { name: /actions/i });
  expect(actions).toBeDisabled();
  for (const box of screen.getAllByRole("checkbox")) expect(box).toBeDisabled();
  expect(dels).toEqual(["/api/players/Ana"]);
});

it("keeps only the failed rows selected after a bulk delete", async () => {
  const p = (id: string) => ({ id, displayName: id, firstName: null, lastName: null });
  const f = stubFetch();
  let left = ["Ana", "Bo"];
  f.mockImplementation(async (url, init) => {
    if (init?.method !== "DELETE") return response({ players: left.map(p) });
    if (url.endsWith("Bo")) return failure("Busy");
    left = ["Bo"];
    return response({});
  });
  render(<PlayersSection />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select all" }));
  fireEvent.keyDown(screen.getByRole("button", { name: /actions/i }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete Selected" }));
  click("Delete");
  await waitFor(() => expect(screen.queryByText("Ana")).toBeNull());
  expect(screen.getByText(/selected/).textContent).toBe("1 player selected");
});

const home = (g: string[]) => (
  <SidebarProvider defaultOpen={false}>
    <HomeClient games={g.map((n) => gameData({ id: n, name: n }))} totalGames={2} collectionName="O" bggUsername={null} lastSyncedAt={null}
      currentUser={{ id: "u", name: "A", email: "a@b.c", role: "admin" }} initialViewMode="list"
      selectedCollection={{ id: "l1", name: "Party", slug: "party", description: null, type: "manual", isPrimary: false, bggUsername: null, gameCount: 2 }} />
  </SidebarProvider>
);

it("drops added games from the selection, also on a one-game retry", async () => {
  const f = stubFetch(); let bad = true;
  f.mockImplementation(async (url, init) => {
    if (init?.method === "POST") return bad && String(init.body).includes("Brass") ? failure("Locked") : response({});
    if (url === "/api/collections") return response({ collections: [{ id: "l2", name: "Other", type: "manual", gameCount: 0 }] });
    return response({ recentJobs: [], pendingCount: 0 });
  });
  render(home(["Azul", "Brass"]));
  await act(async () => {});
  fireEvent.click(screen.getByRole("checkbox", { name: "Select all games" }));
  fireEvent.keyDown(screen.getByRole("button", { name: /Actions \(2\)/ }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: /Add to List/ }));
  click(/Other/);
  await screen.findByText(/1 of 2 failed/);
  bad = false;
  await waitFor(() => expect(screen.getByRole("button", { name: /Other/ })).toBeEnabled());
  click(/Other/);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("button", { name: /Actions \(/ })).toBeNull();
});

it("counts an already removed game as removed", async () => {
  const f = stubFetch();
  f.mockImplementation(async (_u, init) => init?.method === "DELETE" && String(init.body).includes("Brass")
    ? failure("Game is not in this collection", 404) : response({ recentJobs: [], pendingCount: 0 }));
  const v = render(home(["Azul", "Brass", "Catan"]));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select Azul" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select Brass" }));
  fireEvent.keyDown(screen.getByRole("button", { name: /Actions \(2\)/ }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from List" }));
  click("Remove");
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  v.rerender(home(["Catan"]));
  expect(screen.queryByRole("button", { name: /Actions \(/ })).toBeNull();
  expect(toast.error).not.toHaveBeenCalled();
});

it("clears a search error with the search", async () => {
  stubFetch({ "GET /api/players": failure("Search down") });
  const v = render(<PlayerInput value="Ana" onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("combobox"));
  await screen.findByText("Search down");
  v.rerender(<PlayerInput value="" onChange={vi.fn()} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
  expect(screen.queryByText("Search down")).toBeNull();
});

it("LogPlayDialog cannot be closed while saving", async () => {
  const f = stubFetch();
  f.mockImplementation(async (url, init) =>
    init?.method === "POST" ? new Promise<Response>(() => {}) : response({ locations: [] })
  );
  const onOpenChange = vi.fn();
  render(<LogPlayDialog open onOpenChange={onOpenChange} gameId="g" gameName="Azul" />);
  fireEvent.click(screen.getByText("Player 1 name"));
  fireEvent.change(screen.getByPlaceholderText("Search players..."), { target: { value: "Ana" } });
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  click("Log Play");
  await act(async () => {});

  expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  click("Close");
  expect(onOpenChange).not.toHaveBeenCalled();
});

it("creates players one at a time and never twice", async () => {
  const f = stubFetch();
  const created: string[] = [];
  let failBo = true;
  f.mockImplementation(async (url, init) => {
    if (init?.method !== "POST") return response({ players: [], locations: [] });
    if (url === "/api/plays") return response({});
    const { displayName } = JSON.parse(String(init.body));
    created.push(displayName);
    if (displayName === "Bo" && failBo) return failure("Busy");
    return response({ player: { id: displayName, displayName } });
  });
  const onOpenChange = vi.fn();
  render(<LogPlayDialog open onOpenChange={onOpenChange} gameId="g" gameName="Azul" />);
  const name = (placeholder: string, value: string) => {
    fireEvent.click(screen.getByText(placeholder));
    fireEvent.change(screen.getByPlaceholderText("Search players..."), { target: { value } });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  };
  name("Player 1 name", "Bo");
  click(/add player/i);
  name("Player 2 name", "Cy");

  click("Log Play");
  await screen.findByText("Busy");
  // Nothing after the failure was attempted
  expect(created).toEqual(["Bo"]);

  failBo = false;
  click("Log Play");
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(created).toEqual(["Bo", "Bo", "Cy"]);
});

function ConfirmFromMenu() {
  const [confirm, dialog] = useConfirm();
  return (
    <main>
      <DropdownMenu>
        <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={() => confirm({ title: "Sure?" })}>Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog}
    </main>
  );
}

it("useConfirm gives focus back to the menu trigger", async () => {
  render(<ConfirmFromMenu />);
  const trigger = screen.getByRole("button", { name: "Menu" });
  fireEvent.keyDown(trigger, { key: "Enter" });
  const item = await screen.findByRole("menuitem", { name: "Delete" });
  act(() => item.focus());
  fireEvent.click(item);

  click("Cancel");

  await waitFor(() => expect(trigger).toHaveFocus());
});

it.each([
  ["Dialog", Dialog, DialogContent, DialogTitle],
  ["Sheet", Sheet, SheetContent, SheetTitle],
])("using a toast does not close a %s", async (_name, Root, Content, Title) => {
  const onOpenChange = vi.fn();
  render(
    <>
      <Root open onOpenChange={onOpenChange}>
        <Content aria-describedby={undefined}>
          <Title>Form</Title>
        </Content>
      </Root>
      <ol data-sonner-toaster="true">
        <li>Failed</li>
      </ol>
    </>
  );
  // Radix starts listening for outside clicks on the next tick
  await act(async () => new Promise((r) => setTimeout(r, 0)));

  const press = (element: Element) =>
    act(async () => {
      fireEvent.pointerDown(element);
      fireEvent.click(element);
      await new Promise((r) => setTimeout(r, 0));
    });
  await press(screen.getByText("Failed"));
  expect(onOpenChange).not.toHaveBeenCalled();

  await press(document.querySelector("[data-slot$=overlay]")!);
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});
