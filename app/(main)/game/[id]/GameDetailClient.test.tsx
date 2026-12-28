import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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
});
