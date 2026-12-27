import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AppSidebar } from "./AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { CollectionSummary } from "@/lib/collections";

vi.mock("./ThemeSwitcher", () => ({ ThemeSwitcher: () => null }));

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
});

describe("AppSidebar", () => {
  const view = (shareToken: string | null) => (
    <SidebarProvider>
      <AppSidebar
        collections={[
          {
            id: "l1",
            name: "Party",
            slug: "party",
            description: "Loud games",
            type: "manual",
            isPrimary: false,
            gameCount: 0,
            shareToken,
          } as CollectionSummary,
        ]}
        allGamesCount={0}
        user={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
      />
    </SidebarProvider>
  );

  const openMenuItem = async (name: RegExp) => {
    fireEvent.contextMenu(screen.getByRole("link", { name: /party/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name }));
  };

  it("opens Edit List with the list's description", async () => {
    render(view(null));
    await openMenuItem(/edit list/i);

    expect(screen.getByLabelText("Description (optional)")).toHaveValue("Loud games");
  });

  it("updates an open Share dialog when refreshed data arrives", async () => {
    const { rerender } = render(view(null));
    await openMenuItem(/share list/i);
    rerender(view("tok"));

    expect(screen.getByDisplayValue(/token=tok$/)).toBeInTheDocument();
  });
});
