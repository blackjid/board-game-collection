// Failed loads must not look like empty data, and failed saves must be shown
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { toast } from "sonner";
import { GeneralSection } from "./GeneralSection";
import { BoardGameGeekSection } from "./BoardGameGeekSection";
import { UsersSection } from "./UsersSection";
import { PlayersSection } from "./PlayersSection";
import { LocationsSection } from "./LocationsSection";
import { SessionsSection } from "./SessionsSection";
import { SettingsClient } from "../SettingsClient";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/settings",
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const alertText = async () => (await screen.findByRole("alert")).textContent;

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
});
afterEach(() => vi.unstubAllGlobals());

describe("failed loads show an error with Retry", () => {
  it.each([
    ["GeneralSection", <GeneralSection key="g" />, "/api/settings", null],
    ["BoardGameGeekSection", <BoardGameGeekSection key="c" />, "/api/collection/import", null],
    ["UsersSection", <UsersSection key="u" />, "/api/auth/users", "No users found."],
    ["PlayersSection", <PlayersSection key="p" />, "/api/players", /No players found/],
    ["LocationsSection", <LocationsSection key="l" />, "/api/locations", /No locations saved yet/],
    ["SessionsSection", <SessionsSection key="s" />, "/api/pick/sessions/admin", "No sessions found"],
    ["SettingsClient", <SettingsClient key="x" />, "/api/auth/me", null],
  ])("%s", async (_name, element, url, emptyText) => {
    const fetchMock = stubFetch({ [`GET ${url}`]: failure("Database locked") });
    render(element, { wrapper: SidebarProvider });

    expect(await alertText()).toContain("Database locked");
    if (emptyText) expect(screen.queryByText(emptyText)).not.toBeInTheDocument();

    fetchMock.mockClear();
    click("Retry");
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([called]) => String(called).startsWith(url))).toBe(true)
    );
  });
});

describe("failed changes", () => {
  it("GeneralSection keeps the settings instead of storing the error body", async () => {
    stubFetch({
      "GET /api/settings": response({ collectionName: "Mine" }),
      "PATCH /api/settings": failure("Read only"),
    });
    render(<GeneralSection />, { wrapper: SidebarProvider });
    const input = await screen.findByLabelText("Collection name");

    fireEvent.change(input, { target: { value: "Theirs" } });
    click("Save");

    expect(await alertText()).toContain("Read only");
    // Still unsaved against "Mine": typed back, there is nothing to save
    fireEvent.change(input, { target: { value: "Mine" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  const player = (id: string) => ({ id, displayName: id, firstName: null, lastName: null });

  it("PlayersSection keeps the failed players selected", async () => {
    stubFetch({
      "GET /api/players": response({ players: [player("Ana"), player("Bo")] }),
      "DELETE /api/players/Bo": failure("Busy"),
    });
    render(<PlayersSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Select all" }));
    fireEvent.click(screen.getByRole("button", { name: "Actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete selected" }));
    click("Delete");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("1 of 2 failed", { description: "Busy" })
    );
    expect(screen.getByRole("checkbox", { name: "Select Bo" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Select Ana" })).not.toBeChecked();
  });

  it("PlayersSection keeps the form open when saving fails", async () => {
    stubFetch({
      "GET /api/players": response({ players: [] }),
      "POST /api/players": failure("Duplicate name", 409),
    });
    render(<PlayersSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("button", { name: "Add player" }));
    fireEvent.change(screen.getByLabelText(/display name/i), { target: { value: "Ana" } });
    click(/^(Create|Add player|Save)$/);

    expect(await alertText()).toContain("Duplicate name");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("UsersSection keeps the kept-plays notice and reports a refused delete", async () => {
    stubFetch({
      "GET /api/auth/users": response({
        users: [
          { id: "2", email: "b@c.d", name: "Bea", role: "user", _count: { loggedPlays: 3 } },
        ],
      }),
      "DELETE /api/auth/users/2": failure("Last admin", 400),
    });
    render(<UsersSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Select all" }));
    fireEvent.click(screen.getByRole("button", { name: "Actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete selected" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      '3 logged play(s) will be kept and shown as logged by "Deleted user".'
    );
    click("Delete");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("1 of 1 failed", { description: "Last admin" })
    );
  });

  it("LocationsSection reports a failed delete", async () => {
    stubFetch({
      "GET /api/locations": response({
        locations: [{ id: "1", name: "Home", latitude: 1, longitude: 2 }],
      }),
      "DELETE /api/locations/1": failure("In use", 409),
    });
    render(<LocationsSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Select all" }));
    click("Delete selected");
    click("Delete");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("1 of 1 failed", { description: "In use" })
    );
    expect(screen.getByRole("checkbox", { name: "Select Home" })).toBeChecked();
  });

  it("SessionsSection keeps the confirm dialog open when delete fails", async () => {
    stubFetch({
      "GET /api/pick/sessions/admin": response({
        sessions: [
          {
            id: "s1", code: "ABC", hostName: "H", type: "solo", status: "completed",
            createdAt: "2026-01-01", playerCount: 1, gameCount: 1, winnerGame: null,
          },
        ],
        pagination: { total: 1, limit: 50, offset: 0, hasMore: false },
      }),
      "DELETE /api/pick/sessions/admin": failure("Could not delete"),
    });
    render(<SessionsSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("checkbox", { name: "Select session ABC" }));
    click("Delete 1 selected");
    click(/^Delete( \d+)?( Sessions?)?$/);

    expect(await alertText()).toContain("Could not delete");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
