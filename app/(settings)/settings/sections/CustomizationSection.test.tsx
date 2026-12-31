import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
import { CustomizationSection } from "./CustomizationSection";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(),
}));

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
});
afterEach(() => vi.unstubAllGlobals());

describe("CustomizationSection", () => {
  it("saves the piece at once", async () => {
    const fetchMock = stubFetch({ "GET /api/settings": response({ playerPiece: "meeple" }) });
    render(<CustomizationSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("button", { name: "Pawn" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH")!;
    expect(JSON.parse(String(init?.body))).toEqual({ playerPiece: "pawn" });
    expect(pressed("Pawn")).toBe("true");
  });

  it("goes back to the old piece when it fails", async () => {
    stubFetch({
      "GET /api/settings": response({ playerPiece: "meeple" }),
      "PATCH /api/settings": failure("Down"),
    });
    render(<CustomizationSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("button", { name: "Pawn" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Down");
    expect(pressed("Meeple")).toBe("true");
    expect(pressed("Pawn")).toBe("false");
  });
});
