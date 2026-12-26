import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NavUser } from "./NavUser";
import { SidebarProvider } from "@/components/ui/sidebar";

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
});

describe("NavUser", () => {
  it("offers no link to the missing profile page", async () => {
    render(
      <SidebarProvider>
        <NavUser user={{ id: "u", name: "Ann", email: "a@b.c", role: "admin" }} />
      </SidebarProvider>
    );
    fireEvent.keyDown(screen.getByRole("button", { name: /ann/i }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Log out" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Profile" })).not.toBeInTheDocument();
  });
});
