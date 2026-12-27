import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { GeneralSection } from "./GeneralSection";
import { response, stubBrowser, stubFetch } from "@/test/http";

const theme = vi.hoisted(() => ({ theme: "system", setTheme: vi.fn() }));
vi.mock("next-themes", () => ({ useTheme: () => theme }));

const show = async () => {
  const fetchMock = stubFetch({
    "GET /api/settings": response({ collectionName: "Mine" }),
    "PATCH /api/settings": response({ collectionName: "Theirs" }),
  });
  render(<GeneralSection />, { wrapper: SidebarProvider });
  await screen.findByLabelText("Collection name");
  return fetchMock;
};
const stubClipboard = (writeText: (text: string) => Promise<void>) =>
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
});
afterEach(() => vi.unstubAllGlobals());

describe("GeneralSection", () => {
  it("copies the address of the app", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await show();
    stubClipboard(writeText);

    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    expect(await screen.findByRole("button", { name: "Copied!" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(window.location.origin);
  });

  it("shows the address when it cannot be copied", async () => {
    await show();
    stubClipboard(() => Promise.reject(new Error("Not allowed")));

    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(window.location.origin);
  });

  it("changes the theme and marks the current one", async () => {
    await show();
    expect(screen.getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Light" }));

    expect(theme.setTheme).toHaveBeenCalledWith("light");
  });

  it("saves the name on Enter, which submits the form", async () => {
    const fetchMock = await show();
    const input = screen.getByLabelText("Collection name");

    fireEvent.change(input, { target: { value: "Theirs" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ collectionName: "Theirs" });
    });
  });
});
