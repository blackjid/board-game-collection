import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CreateListDialog, EditListDialog, ShareListDialog } from "./ListDialogs";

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

const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body });
const preview = (count: number) => ({ count, games: [] });

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch.mockResolvedValue(answer({ ...preview(3), collection: { ...list, slug: "quick" } }));
});

const radio = (name: string) => screen.getByRole("radio", { name });

function choose(rule: string) {
  if (!screen.queryByRole("radio", { name: rule })) fireEvent.click(radio("A rule chooses"));
  fireEvent.click(radio(rule));
}

describe("smart list dialogs", () => {
  it("creates a list with a rule, showing how many games match", async () => {
    render(<CreateListDialog open onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Short" } });
    choose("Quick games");

    expect(await screen.findByText("3 games match now")).toBeInTheDocument();
    const minutes = screen.getByLabelText("Longest play time (minutes)");
    const create = screen.getByRole("button", { name: "Create list" });
    for (const bad of ["2", ""]) {
      fireEvent.change(minutes, { target: { value: bad } });
      expect(create).toBeDisabled();
      expect(screen.getByRole("alert")).toHaveTextContent("a whole number from 5 to 600");
      // The count of another number is gone at once
      expect(screen.queryByText("3 games match now")).not.toBeInTheDocument();
    }
    fireEvent.change(minutes, { target: { value: "45" } });
    const more = screen.getByRole("button", { name: "More: Longest play time (minutes)" });
    fireEvent.click(more);
    expect(minutes).toHaveValue(50);
    fireEvent.click(create);

    await waitFor(() =>
      expect(bodies("/api/collections")).toEqual([
        { name: "Short", description: null, isPublic: false, rule: { type: "quick", config: { minutes: 50 } } },
      ])
    );
  });

  it("drops a late answer and offers a retry after a failure", async () => {
    let late: (answer: unknown) => void = () => {};
    mockFetch.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    render(<CreateListDialog open onOpenChange={vi.fn()} />);
    choose("Most played");
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));

    mockFetch.mockResolvedValueOnce(answer({ error: "Database is busy" }, false));
    choose("Never played");
    late(answer(preview(9)));

    expect(await screen.findByRole("alert")).toHaveTextContent("Database is busy");
    expect(screen.queryByText("9 games match now")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("3 games match now")).toBeInTheDocument();
  });

  it("keeps the rule and number through a change of mind", () => {
    render(<CreateListDialog open onOpenChange={vi.fn()} />);
    choose("Quick games");
    const minutes = () => screen.getByLabelText("Longest play time (minutes)");
    fireEvent.change(minutes(), { target: { value: "600" } });
    const more = screen.getByRole("button", { name: "More: Longest play time (minutes)" });
    expect(more).toHaveAttribute("aria-disabled", "true");
    expect(more).toBeEnabled();
    fireEvent.click(radio("I choose them"));
    fireEvent.click(radio("A rule chooses"));
    expect(radio("Quick games")).toBeChecked();
    expect(minutes()).toHaveValue(600);
  });

  it("warns when a rule about plays is made public", () => {
    render(<CreateListDialog open onOpenChange={vi.fn()} />);
    choose("Never played");
    expect(warning()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Public" }));
    expect(warning()).toHaveTextContent("play history");
    choose("Recently added");
    expect(warning()).not.toBeInTheDocument();
  });

  it("saves only a changed rule when editing", async () => {
    render(<EditListDialog open onOpenChange={vi.fn()} list={{ ...list, isPublic: true }} />);
    expect(screen.getByLabelText("Longest play time (minutes)")).toHaveValue(30);
    expect(screen.queryByRole("radio", { name: "I choose them" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Fast" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bodies("/api/collections/s")).toEqual([{ name: "Fast" }]));

    choose("Never played");
    expect(warning()).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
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
