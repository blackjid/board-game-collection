import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { toast } from "sonner";
import { DataSection } from "./DataSection";
import { response, stubBrowser, stubFetch } from "@/test/http";

const { search, replace } = vi.hoisted(() => ({ search: { value: "" }, replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(search.value),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  search.value = "";
  stubBrowser();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("DataSection", () => {
  it.each([
    ["1.1", "/api/export/collection?format=csv"],
    ["1,1", "/api/export/collection?format=csv&separator=semicolon"],
  ])("asks for the CSV of a locale that writes %s", async (decimal, url) => {
    vi.spyOn(Number.prototype, "toLocaleString").mockReturnValue(decimal);
    const fetch = stubFetch();
    fetch.mockResolvedValue(response({ error: "Nope" }, 500));
    render(<DataSection />, { wrapper: SidebarProvider });

    click("Download collection as CSV");

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Export failed", expect.anything()));
    expect(fetch.mock.calls[0][0]).toBe(url);
  });

  it("posts the backup as a form, so the browser streams it", () => {
    render(<DataSection />, { wrapper: SidebarProvider });

    const form = screen.getByRole("button", { name: "Download backup" }).closest("form")!;

    expect(form.getAttribute("method")).toBe("post");
    expect(form.getAttribute("action")).toBe("/api/export/backup");
  });

  it("says why the backup did not start, once back on the page", () => {
    search.value = "section=data&backup=busy";

    render(<DataSection />, { wrapper: SidebarProvider });

    expect(toast.error).toHaveBeenCalledWith(
      "Could not download the backup",
      expect.objectContaining({ description: expect.stringContaining("already being downloaded") })
    );
    expect(replace).toHaveBeenCalledWith("/settings?section=data");
  });
});
