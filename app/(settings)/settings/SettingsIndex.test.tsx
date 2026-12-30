import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SETTINGS_GROUPS } from "@/components/settings-sections";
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
    render(<SettingsIndex />, { wrapper: SidebarProvider });
    const sections = SETTINGS_GROUPS.flatMap((group) => group.sections);
    expect(sections.map(({ id }) => id).sort()).toEqual(Object.keys(SECTION_COMPONENTS).sort());
    for (const { id, label } of sections) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", `/settings?section=${id}`);
    }
  });
});
