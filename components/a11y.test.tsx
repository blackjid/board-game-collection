import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import QRCodeModal from "./QRCodeModal";
import { GameTable } from "./GameTable";
import { SkipLink } from "./SkipLink";
import { PlaysClient } from "@/app/(main)/plays/PlaysClient";
import { SidebarProvider } from "./ui/sidebar";
import { playsPageProps } from "@/test/factories";
import { Checkbox } from "./ui/checkbox";
import type { GameListData } from "@/lib/game-data";
import type { GamePlayData } from "@/types/play";

vi.mock("qrcode", () => ({ default: { toCanvas: vi.fn() } }));
// Needs a sidebar around it
vi.mock("./SiteHeader", () => ({ SiteHeader: () => null }));

const game = {
  id: "13",
  name: "Catan",
  isExpansion: false,
  expandsGames: [],
  designers: [],
  collections: [],
} as unknown as GameListData;

describe("accessible names and roles", () => {
  it("shows the invite code in a labelled dialog that Esc closes", () => {
    const onClose = vi.fn();
    render(<QRCodeModal sessionCode="ABC123" onClose={onClose} />);

    const dialog = screen.getByRole("dialog", { name: "Invite Players" });
    fireEvent.keyDown(dialog, { key: "Escape" });

    expect(onClose).toHaveBeenCalled();
  });

  it("links each table row by name and says how the table is sorted", () => {
    render(<GameTable games={[game]} sortField="year" sortDirection="desc" />);

    expect(screen.getByRole("link", { name: "Catan" })).toHaveAttribute("href", "/game/13");
    expect(screen.getByRole("columnheader", { name: "Year" })).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByRole("columnheader", { name: "Name" })).not.toHaveAttribute("aria-sort");
  });

  it("has a skip link to the content", () => {
    render(<SkipLink />);

    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#content");
  });

  it("reports a partly checked box as mixed", () => {
    render(<Checkbox indeterminate aria-label="Select all" />);

    expect(screen.getByRole("checkbox", { name: "Select all" })).toHaveAttribute("aria-checked", "mixed");
  });

  it("names the play page's icon buttons and picture links after the game", () => {
    const play = {
      id: "p1",
      gameId: "13",
      game: { id: "13", name: "Catan", thumbnail: null },
      loggedById: "u1",
      playedAt: "2026-01-02T12:00:00.000Z",
      players: [],
      expansionsUsed: [],
    } as unknown as GamePlayData;
    render(
      <SidebarProvider>
      <PlaysClient
        {...playsPageProps}
        plays={{ items: [play], nextCursor: null, total: 1 }}
        games={[]}
        currentUser={{ id: "u1", role: "user" } as never}
      />
      </SidebarProvider>
    );

    // The thumbnail and the title both link to the game
    for (const link of screen.getAllByRole("link", { name: "Catan" })) {
      expect(link).toHaveAttribute("href", "/game/13");
    }
    fireEvent.click(screen.getByRole("button", { name: "Actions for play of Catan" }));
    expect(screen.getByRole("menuitem", { name: "Edit play" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete play" })).toBeInTheDocument();
  });
});
