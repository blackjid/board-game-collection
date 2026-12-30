import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { SessionsSection } from "./SessionsSection";
import { response, stubBrowser, stubFetch } from "@/test/http";
import { pickOption } from "@/test/pick-option";

const session = (code: string) => ({
  id: code,
  code,
  type: "solo",
  hostName: "H",
  status: "completed",
  createdAt: "2026-01-01T00:00:00Z",
  winnerGame: null,
  playerCount: 1,
  gameCount: 1,
});

const page = (codes: string[], nextCursor: string | null = null) =>
  response({
    sessions: codes.map(session),
    nextCursor,
    total: 60,
    stats: { solo: 60, collaborative: 0, completed: 60 },
  });

// A full page: fewer rows with a next cursor would be topped up at once
const FIRST = Array.from({ length: 50 }, (_, i) => `S${i}`);

beforeEach(() => {
  stubBrowser();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("SessionsSection", () => {
  it("ignores a page that arrives after the filter changed", async () => {
    let finishOld!: (r: Response) => void;
    stubFetch().mockImplementation(async (url) => {
      if (String(url).includes("cursor=")) return new Promise<Response>((r) => (finishOld = r));
      return String(url).includes("type=solo") ? page(["NEW"]) : page(FIRST, "next");
    });
    render(<SessionsSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    fireEvent.click(await screen.findByRole("combobox", { name: "Type" }));
    pickOption(await screen.findByRole("option", { name: "Solo" }));
    expect(await screen.findByText("NEW")).toBeInTheDocument();

    await act(async () => finishOld(page(["LATE"])));

    expect(screen.queryByText("LATE")).not.toBeInTheDocument();
    expect(screen.getByText("NEW")).toBeInTheDocument();
  });

  it("shows the fresh first page when the later ones fail to refresh", async () => {
    let fail = false;
    stubFetch().mockImplementation(async (url) => {
      if (!String(url).includes("cursor=")) return page(fail ? ["NEW", ...FIRST.slice(1)] : FIRST, "next");
      return fail ? response({ error: "Down" }, 500) : page(["OLDER"]);
    });
    render(<SessionsSection />, { wrapper: SidebarProvider });

    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByText("OLDER")).toBeInTheDocument();

    fail = true;
    fireEvent.click(document.querySelector("svg.lucide-refresh-cw")!.closest("button")!);

    expect(await screen.findByText("NEW")).toBeInTheDocument();
    expect(screen.queryByText("OLDER")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Down");
  });

  it("shows it is loading after a filter change, not when the same one is picked", async () => {
    stubFetch().mockImplementation(async (url) =>
      String(url).includes("type=solo") ? new Promise<Response>(() => {}) : page(["OLD"])
    );
    render(<SessionsSection />, { wrapper: SidebarProvider });
    await screen.findByText("OLD");
    const pick = async (name: string) => {
      if (!screen.queryByRole("combobox", { name: "Type" }))
        fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
      fireEvent.click(await screen.findByRole("combobox", { name: "Type" }));
      pickOption(await screen.findByRole("option", { name }));
    };

    await pick("All types");
    expect(screen.getByText("OLD")).toBeInTheDocument();

    await pick("Solo");
    expect(screen.getByText("Loading sessions...")).toBeInTheDocument();
    expect(screen.queryByText("OLD")).not.toBeInTheDocument();
  });

  it("deletes only the row asked for, and leaves the ticked ones ticked", async () => {
    let codes = ["A", "B", "C"];
    const fetchMock = stubFetch();
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method !== "DELETE") return page(codes);
      codes = ["A", "B"];
      return response({});
    });
    render(<SessionsSection />, { wrapper: SidebarProvider });
    const box = (code: string) => screen.getByRole("checkbox", { name: `Select session ${code}` });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select session A" }));
    fireEvent.click(box("B"));
    const deleteC = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Actions for session C" }));
      fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
      return screen.findByRole("dialog");
    };

    await deleteC();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(box("A")).toBeChecked();
    expect(box("B")).toBeChecked();
    expect(box("C")).not.toBeChecked();

    await deleteC();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("C")).not.toBeInTheDocument());

    const sent = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ sessionIds: ["C"] });
    expect(box("A")).toBeChecked();
    expect(box("B")).toBeChecked();
  });
});
