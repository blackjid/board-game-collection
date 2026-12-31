import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { settingsGroups } from "@/components/settings-sections";
import { SidebarProvider } from "@/components/ui/sidebar";
import { stubBrowser } from "@/test/http";
import { SECTION_COMPONENTS } from "./SettingsClient";
import { SettingsIndex } from "./SettingsIndex";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/settings",
}));

describe("SettingsIndex", () => {
  it("leads to every section there is", () => {
    stubBrowser();
    render(<SettingsIndex askEnabled />, { wrapper: SidebarProvider });
    const sections = settingsGroups(true).flatMap((group) => group.sections);
    expect(sections.map(({ id }) => id).sort()).toEqual(Object.keys(SECTION_COMPONENTS).sort());
    for (const { id, label } of sections) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", `/settings?section=${id}`);
    }
  });
  it("does not mention Ask when the server has no key", () => {
    stubBrowser();
    render(<SettingsIndex askEnabled={false} />, { wrapper: SidebarProvider });
    expect(screen.queryByRole("link", { name: "Ask" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "About" })).toBeInTheDocument();
  });
});
