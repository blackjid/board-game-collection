import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { PlaysClient } from "./plays/PlaysClient";
import { GameDetailClient } from "./game/[id]/GameDetailClient";
import PickPage from "./pick/page";
import JoinPage from "./pick/join/page";
import ListPickerPage from "./pick/lists/[slug]/page";
import { SidebarProvider } from "@/components/ui/sidebar";
import { gameData } from "@/test/factories";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
import type { GamePlayData } from "@/types/play";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const play: GamePlayData = {
  id: "play1",
  gameId: "g",
  loggedById: "u",
  playedAt: new Date("2026-01-03T12:00:00Z"),
  location: null,
  savedLocationId: null,
  duration: null,
  notes: null,
  outcome: null,
  game: { id: "g", name: "Azul", thumbnail: null },
  loggedBy: { id: "u", name: "A" },
  players: [],
  expansionsUsed: [],
};
const page = (...items: GamePlayData[]) => ({ items, nextCursor: null, total: items.length });
const user = { id: "u", name: "A", email: "a@b.c", role: "admin" };

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
  window.scrollTo = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

const deleteFirstPlay = (container: HTMLElement) => {
  // The game page keeps it in the play's menu, the plays page on an icon button
  const menu = screen.queryAllByRole("button", { name: /^Actions for play/ })[0];
  if (menu) {
    fireEvent.click(menu);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete play" }));
  } else {
    fireEvent.click(container.querySelector("svg.lucide-trash-2")!.closest("button")!);
  }
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
};

describe("deleting a play", () => {
  it.each([
    ["plays page", <PlaysClient key="p" plays={page(play)} games={[]} currentUser={user} />],
    [
      "game page",
      <GameDetailClient
        key="g"
        game={gameData({ id: "g", name: "Azul" })}
        currentUser={user}
        lists={[]}
        plays={page(play)}
      />,
    ],
  ])("on the %s refreshes the server data", async (_name, element) => {
    stubFetch({ "DELETE /api/plays/play1": response({}) });
    const { container } = render(<SidebarProvider>{element}</SidebarProvider>);

    deleteFirstPlay(container);

    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("keeps the loaded pages when the refresh arrives", async () => {
    const named = (id: string, name: string) => ({ ...play, id, game: { ...play.game!, name } });
    const [one, two, three] = [play, named("play2", "Second"), named("play3", "Third")];
    stubFetch({
      "DELETE /api/plays/play1": response({}),
      "GET /api/plays": response({ plays: [three], nextCursor: null, total: 3 }),
    });
    const client = (plays: Parameters<typeof PlaysClient>[0]["plays"]) => (
      <SidebarProvider>
        <PlaysClient plays={plays} games={[]} currentUser={user} />
      </SidebarProvider>
    );
    const { container, rerender } = render(
      client({ items: [one, two], nextCursor: "c", total: 3 })
    );
    fireEvent.click(screen.getByRole("button", { name: /load more/i }));
    await screen.findByText("Third");

    deleteFirstPlay(container);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    // What the server sends then: its first page only
    rerender(client({ items: [two], nextCursor: "c", total: 2 }));

    await waitFor(() => expect(screen.queryByText("Azul")).not.toBeInTheDocument());
    expect(screen.getByText("Second")).toBeInTheDocument();
    expect(await screen.findByText("Third")).toBeInTheDocument();
  });

  it.each([
    ["plays page", <PlaysClient key="p" plays={page(play)} games={[]} currentUser={user} />],
    [
      "game page",
      <GameDetailClient
        key="g"
        game={gameData({ id: "g", name: "Azul" })}
        currentUser={user}
        lists={[]}
        plays={page(play)}
      />,
    ],
  ])("on the %s keeps the dialog and the play when it fails", async (_name, element) => {
    stubFetch({ "DELETE /api/plays/play1": failure("Not yours", 403) });
    const { container } = render(<SidebarProvider>{element}</SidebarProvider>);

    deleteFirstPlay(container);

    expect(await screen.findByRole("alert")).toHaveTextContent("Not yours");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("game page lists", () => {
  it("leaves a list unchecked when adding fails", async () => {
    stubFetch({ "POST /api/collections/l1/games/bulk": failure("List is gone", 404) });
    render(
      <SidebarProvider>
        <GameDetailClient
          game={gameData({ id: "g", name: "Azul" })}
          currentUser={user}
          lists={[{ id: "l1", name: "Party", gameIds: [] }] as never}
          plays={page()}
        />
      </SidebarProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /add to list/i }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Party" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Failed to add to list", {
        description: "List is gone",
      })
    );
  });
});

describe("pick pages", () => {
  it("shows a load error instead of an empty collection", async () => {
    stubFetch({ "GET /api/pick": failure("Down") });
    render(<PickPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Down");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows a load error for a list that exists but failed", async () => {
    stubFetch({ "GET /api/lists/party/pick": failure("Down") });
    await act(async () => {
      render(
        await ListPickerPage({
          params: Promise.resolve({ slug: "party" }),
          searchParams: Promise.resolve({}),
        })
      );
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("Down");
    expect(screen.queryByText("List Not Found")).not.toBeInTheDocument();
  });

  it("shows why joining failed", async () => {
    stubFetch({
      "GET /api/pick/sessions/ABC123": response({
        session: { status: "active", hostName: "H" },
        games: [],
        players: [],
      }),
      "POST /api/pick/sessions/ABC123/join": failure("Session is full", 400),
    });
    render(<JoinPage />);

    fireEvent.change(screen.getByPlaceholderText("ABC123"), { target: { value: "ABC123" } });
    fireEvent.change(screen.getByPlaceholderText(/name/i), { target: { value: "Bo" } });
    const join = screen.getByRole("button", { name: /join/i });
    await waitFor(() => expect(join).toBeEnabled());
    fireEvent.click(join);

    expect(await screen.findByText("Session is full")).toBeInTheDocument();
  });
});
