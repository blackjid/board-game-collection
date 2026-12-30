import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AppSidebar } from "./AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { SidebarCollection } from "@/lib/collections";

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
  const view = (shareToken: string | null, isLocked = false) => (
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
            isLocked,
          } as SidebarCollection,
        ]}
        user={{ id: "u", name: "A", email: "a@b.c", role: "admin" }}
      />
    </SidebarProvider>
  );

  const openMenuItem = async (name: RegExp) => {
    fireEvent.contextMenu(screen.getByRole("link", { name: /party/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name }));
  };

  it("opens Edit list with the list's description", async () => {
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

  it("marks a locked list, which must be unlocked before it is deleted", async () => {
    render(view(null, true));
    expect(screen.getByRole("img", { name: "Locked" })).toBeInTheDocument();
    fireEvent.contextMenu(screen.getByRole("link", { name: /party/i }));

    expect(await screen.findByRole("menuitem", { name: "Unlock list" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /delete list/i })).toHaveAttribute("aria-disabled", "true");
  });

  const links = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));
  const sidebar = (user: React.ComponentProps<typeof AppSidebar>["user"]) =>
    render(
      <SidebarProvider>
        <AppSidebar collections={[]} user={user} />
      </SidebarProvider>
    );

  it("gives a visitor the games and a way to sign in", () => {
    sidebar(null);

    expect(links()).toEqual(["/", "/", "/login"]);
    expect(screen.queryByRole("button", { name: "New list" })).not.toBeInTheDocument();
  });

  it("gives an admin plays, statistics, a new list and the settings", () => {
    sidebar({ id: "u", name: "A", email: "a@b.c", role: "admin" });

    expect(links()).toEqual(["/", "/", "/plays", "/stats", "/settings"]);
    expect(screen.getByRole("button", { name: "New list" })).toBeInTheDocument();
  });
});
