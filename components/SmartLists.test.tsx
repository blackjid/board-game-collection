import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CreateListDialog, EditListDialog, ShareListDialog } from "./ListDialogs";
import { pickOption } from "@/test/pick-option";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const mockFetch = vi.fn();
global.fetch = mockFetch;

const bodies = (url: string) =>
  mockFetch.mock.calls.filter(([u]) => u === url).map(([, init]) => JSON.parse(init.body));

const list = {
  id: "s",
  name: "Quick",
  slug: "quick",
  description: null,
  type: "automatic",
  autoRuleType: "quick",
  autoRuleConfig: '{"minutes":30}',
};

const warning = () => screen.queryByRole("note");

beforeAll(() => {
  // Select needs these, which jsdom lacks
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({ count: 3, collection: { ...list, slug: "quick" } }),
  });
});

async function choose(rule: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Games" }));
  pickOption(await screen.findByRole("option", { name: rule }));
}

describe("smart list dialogs", () => {
  it("creates a list with a rule, showing how many games match", async () => {
    render(<CreateListDialog open onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Short" } });
    await choose("Quick games");

    expect(await screen.findByText("Matches 3 games now")).toBeInTheDocument();
    const minutes = screen.getByLabelText("Longest play time (minutes)");
    fireEvent.change(minutes, { target: { value: "2" } });
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    fireEvent.change(minutes, { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() =>
      expect(bodies("/api/collections")).toEqual([
        { name: "Short", description: null, isPublic: false, rule: { type: "quick", config: { minutes: 45 } } },
      ])
    );
  });

  it("warns when a rule about plays is made public", async () => {
    render(<CreateListDialog open onOpenChange={vi.fn()} />);
    await choose("Never played");
    expect(warning()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Public" }));
    expect(warning()).toHaveTextContent("play history");
    await choose("Recently added");
    expect(warning()).not.toBeInTheDocument();
  });

  it("saves only a changed rule when editing", async () => {
    render(<EditListDialog open onOpenChange={vi.fn()} list={{ ...list, isPublic: true }} />);
    expect(screen.getByLabelText("Longest play time (minutes)")).toHaveValue(30);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Fast" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bodies("/api/collections/s")).toEqual([{ name: "Fast" }]));

    await choose("Never played");
    expect(warning()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(bodies("/api/collections/s")[1].rule).toEqual({ type: "never_played", config: {} })
    );
  });

  it("warns when sharing a list about plays", () => {
    render(<ShareListDialog open onOpenChange={vi.fn()} list={{ ...list, autoRuleType: "top_played" }} />);
    expect(warning()).toHaveTextContent("play history");
  });
});
