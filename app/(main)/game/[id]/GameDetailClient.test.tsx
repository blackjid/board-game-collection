import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GameDetailClient } from "./GameDetailClient";
import { ShareTokenProvider } from "@/components/ShareTokenProvider";
import { SidebarProvider } from "@/components/ui/sidebar";
import { gameData } from "@/test/factories";
import { stubBrowser } from "@/test/http";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/game/1",
}));

describe("GameDetailClient badges", () => {
  stubBrowser();
  const user = { id: "u", name: null, email: "u@x", role: "user" };

  it.each([
    ["a user", { currentUser: user, token: null, owned: false }, true],
    ["a visitor, on a game home lists", { currentUser: null, token: null, owned: true }, true],
    ["a visitor, on a game home lacks", { currentUser: null, token: null, owned: false }, false],
    ["a share-link visitor", { currentUser: null, token: "tok", owned: true }, false],
  ])("for %s", (_, { currentUser, token, owned }, linked) => {
    render(
      <ShareTokenProvider token={token}>
        <SidebarProvider>
          <GameDetailClient
            game={gameData({
              designers: ["Ann"],
              categories: ["Card Game"],
              mechanics: ["Drafting"],
              collections: owned ? [{ id: "p", name: "Mine", type: "manual", isPrimary: true }] : [],
            })}
            currentUser={currentUser}
            lists={[]}
            plays={{ items: [], nextCursor: null, total: 0 }}
          />
        </SidebarProvider>
      </ShareTokenProvider>
    );

    for (const name of ["Ann", "Card Game", "Drafting"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
      expect(screen.queryAllByRole("link", { name })).toHaveLength(linked ? 1 : 0);
    }
  });

  it("shows a locked list in Add to list, but does not let it change", async () => {
    render(
      <SidebarProvider>
        <GameDetailClient
          game={gameData({ id: "1" })}
          currentUser={{ ...user, role: "admin" }}
          lists={[
            { id: "a", name: "Party", isLocked: true, isWishlist: false, gameIds: ["1"] },
            { id: "b", name: "Other", isLocked: false, isWishlist: false, gameIds: [] },
          ]}
          plays={{ items: [], nextCursor: null, total: 0 }}
        />
      </SidebarProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Add to list" }));

    const locked = await screen.findByRole("menuitemcheckbox", { name: /Party.*Locked/ });
    expect(locked).toHaveAttribute("aria-disabled", "true");
    expect(locked).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemcheckbox", { name: "Other" })).not.toHaveAttribute("aria-disabled", "true");
  });
});
