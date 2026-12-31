import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { DEFAULT_ASK_SETTINGS, type AskStatus } from "@/lib/ai-models";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";
import { pickOption } from "@/test/pick-option";
import { AskSection } from "./AskSection";

const status = (overrides: Partial<AskStatus> = {}): AskStatus => ({
  settings: DEFAULT_ASK_SETTINGS,
  used: 1.2,
  ...overrides,
});

const show = async (initial = status(), routes: Record<string, Response> = {}) => {
  const fetchMock = stubFetch({ "GET /api/settings/ask": response(initial), ...routes });
  render(<AskSection />, { wrapper: SidebarProvider });
  await screen.findByText("Who can ask");
  return fetchMock;
};
const sent = (fetchMock: ReturnType<typeof stubFetch>, method: string) => {
  const call = fetchMock.mock.calls.find(([, init]) => init?.method === method);
  return call && JSON.parse(String(call[1]?.body));
};

beforeEach(stubBrowser);
afterEach(() => vi.unstubAllGlobals());

describe("AskSection", () => {
  it("applies a choice on Save, never on selection", async () => {
    const saved = status({ settings: { ...DEFAULT_ASK_SETTINGS, access: "managers" } });
    const fetchMock = await show(status(), { "PATCH /api/settings/ask": response(saved) });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.click(screen.getByRole("combobox", { name: "Who can ask" }));
    pickOption(await screen.findByRole("option", { name: "Collection managers" }));
    expect(sent(fetchMock, "PATCH")).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent(fetchMock, "PATCH")).toEqual({ access: "managers" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeDisabled());
  });

  it("says so when the settings cannot be loaded", async () => {
    stubFetch({ "GET /api/settings/ask": failure() });
    render(<AskSection />, { wrapper: SidebarProvider });
    expect(await screen.findByRole("alert")).toHaveTextContent("Boom");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
