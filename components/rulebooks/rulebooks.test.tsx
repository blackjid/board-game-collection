import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GameRulebooksClient } from "./GameRulebooksClient";
import { RulebooksClient } from "./RulebooksClient";
import { SidebarProvider } from "@/components/ui/sidebar";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/ask/rulebooks/1" }));

const game = { id: "1", name: "Glass Orchard", image: null };
const book = { id: "b1", name: "Rules EN", language: "en", pageCount: 24, source: "files.example" };
const show = (node: React.ReactNode) => render(<SidebarProvider>{node}</SidebarProvider>);
const pdf = new File(["%PDF-"], "rules.pdf", { type: "application/pdf" });

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
});

describe("GameRulebooksClient", () => {
  const openAdd = () => {
    show(<GameRulebooksClient game={game} rulebooks={[]} houseRules={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Add rulebook" }));
    const dialog = within(screen.getByRole("dialog"));
    return { dialog, add: dialog.getByRole("button", { name: "Add rulebook" }), link: dialog.getByLabelText(/paste a link/) };
  };

  it("sends the file itself, and keeps it chosen when it is refused", async () => {
    const fetchMock = stubFetch({ "POST /api/rulebooks": failure("This PDF can’t be read", 422) });
    const { dialog, add } = openAdd();
    expect(add).toBeDisabled();
    fireEvent.change(dialog.getByTestId("pdf"), { target: { files: [pdf] } });
    fireEvent.click(add);
    expect(await dialog.findByRole("alert")).toHaveTextContent("This PDF can’t be read");
    expect(dialog.getByText("rules.pdf")).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/rulebooks?game=1&name=rules.pdf");
    expect(init).toMatchObject({ body: pdf, headers: { "Content-Type": "application/pdf" } });
  });

  it("sends a link instead of a file chosen before", async () => {
    const fetchMock = stubFetch({ "POST /api/rulebooks": response({}, 201) });
    const { dialog, add, link } = openAdd();
    fireEvent.change(dialog.getByTestId("pdf"), { target: { files: [pdf] } });
    fireEvent.change(link, { target: { value: "https://files.example/a.pdf" } });
    fireEvent.click(add);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][1]?.body).toBe('{"gameId":"1","url":"https://files.example/a.pdf"}');
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("deletes a book only after asking", async () => {
    const fetchMock = stubFetch();
    show(<GameRulebooksClient game={game} rulebooks={[book]} houseRules="We share ties." />);
    expect(screen.getByRole("link", { name: /Rules EN/ })).toHaveAttribute("href", "/api/rulebooks/b1/file");
    expect(screen.getByText("English, 24 pages, from files.example")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Rules EN" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete rulebook" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete rulebook" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/rulebooks/b1", expect.objectContaining({ method: "DELETE" })));
  });

  it("saves house rules", async () => {
    const fetchMock = stubFetch();
    show(<GameRulebooksClient game={game} rulebooks={[]} houseRules={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByRole("textbox", { name: "House rules" }), { target: { value: "We share ties." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]).toEqual(["/api/games/1/house-rules", expect.objectContaining({ body: '{"text":"We share ties."}' })]);
  });
});

describe("RulebooksClient", () => {
  it("tells which games are ready, and with what", () => {
    show(
      <RulebooksClient
        games={[
          { ...game, rulebooks: [book], hasHouseRules: true },
          { id: "2", name: "Signal Peak", image: null, rulebooks: [], hasHouseRules: false },
        ]}
      />
    );
    expect(screen.getByRole("link", { name: /^Glass Orchard ?English, 24 pages, house rules$/ })).toHaveAttribute("href", "/ask/rulebooks/1");
    expect(screen.getByRole("heading", { name: "No rulebook" }).parentElement).toHaveTextContent("Signal Peak");
  });
});
