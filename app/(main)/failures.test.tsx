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

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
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
  ])("on the %s keeps the dialog and the play when it fails", async (_name, element) => {
    stubFetch({ "DELETE /api/plays/play1": failure("Not yours", 403) });
    const { container } = render(<SidebarProvider>{element}</SidebarProvider>);

    // Icon-only button on the play card
    fireEvent.click(container.querySelector("svg.lucide-trash-2")!.closest("button")!);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Not yours");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("game page lists", () => {
  it("leaves a list unchecked when adding fails", async () => {
    stubFetch({ "POST /api/collections/l1/games": failure("List is gone", 404) });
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

    fireEvent.keyDown(screen.getByRole("button", { name: /add to list/i }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Party" }));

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
      render(<ListPickerPage params={Promise.resolve({ slug: "party" })} />);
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
