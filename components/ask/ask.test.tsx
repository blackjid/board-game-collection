import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";

import { AskClient } from "./AskClient";
import { AskGameClient } from "./AskGameClient";
import { ChatClient } from "./ChatClient";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { AnswerEvent, AnswerStatus, OpenChat } from "@/lib/chat-types";
import { failure, response, stubBrowser, stubFetch } from "@/test/http";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/ask/c1" }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

/** The connection to the answer, driven by the test */
class Stream {
  static all: Stream[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor(readonly url: string) {
    Stream.all.push(this);
  }
  static send(...events: AnswerEvent[]) {
    act(() => events.forEach((event) => Stream.all.at(-1)!.onmessage?.({ data: JSON.stringify(event) })));
  }
}

const chat = (status: AnswerStatus = "done", text = ""): OpenChat => ({
  id: "c1",
  title: "What fits?",
  game: null,
  rulebooks: [],
  activeAt: "2026-12-30T10:00:00Z",
  archived: false,
  games: {},
  messages: [
    { id: "q1", role: "user", text: "What fits?", status: "done" },
    { id: "a1", role: "assistant", text, status },
  ],
});
const game = {
  image: null, minPlayers: 2, maxPlayers: 4, playerCounts: null, minPlaytime: 30, maxPlaytime: 45, rating: 8.1, lastPlayed: null,
};
const show = (node: React.ReactNode) => render(<SidebarProvider>{node}</SidebarProvider>);
const showChat = (value: OpenChat, isAdmin = false) => show(<ChatClient chat={value} isAdmin={isAdmin} />);
const field = () => screen.getByRole("textbox");
const write = (text: string) => fireEvent.change(field(), { target: { value: text } });
const menuItem = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const posted = (fetchMock: ReturnType<typeof stubFetch>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([url, init]) => [url, init?.body && JSON.parse(init.body as string)]);

beforeEach(() => {
  vi.clearAllMocks();
  stubBrowser();
  window.scrollTo = vi.fn();
  Stream.all = [];
  vi.stubGlobal("EventSource", Stream);
});

describe("AskClient", () => {
  it("says where questions go before the first one, and sends it only then", async () => {
    const fetchMock = stubFetch({ "POST /api/chats": response({ chatId: "c1" }, 202) });
    show(<AskClient chats={[]} examples={["What fits?"]} isNew />);
    expect(screen.queryByRole("link", { name: "Archived" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "What fits?" }));
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(posted(fetchMock)).toEqual([]);

    write("Who won?");
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/ask/c1"));
    expect(posted(fetchMock)).toEqual([["/api/chats", { text: "Who won?" }]]);
  });

  it("keeps the question when a limit refuses it, and says why", async () => {
    stubFetch({ "POST /api/chats": failure("You can ask again tomorrow.", 429) });
    show(<AskClient chats={[]} examples={[]} isNew={false} />);
    write("Who won?");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You can ask again tomorrow.");
    expect(field()).toHaveValue("Who won?");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("does not ask without a connection", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    show(<AskClient chats={[]} examples={["What fits?"]} isNew={false} />);
    expect(field()).toBeDisabled();
    expect(field()).toHaveAttribute("placeholder", "Asking needs a connection");
    expect(screen.getByRole("button", { name: "What fits?" })).toBeDisabled();
    vi.restoreAllMocks();
  });
});

describe("ChatClient", () => {
  it("shows the answer as it is written, with its games", () => {
    showChat(chat("running"));
    expect(Stream.all[0].url).toBe("/api/chats/c1/stream");
    expect(screen.getAllByText("Thinking...").length).toBeGreaterThan(0);

    Stream.send(
      { type: "answer", message: { id: "a1", role: "assistant", text: "", status: "running" } },
      { type: "looking", at: "plays" }
    );
    expect(screen.getAllByText("Looking through the plays...").length).toBeGreaterThan(0);

    Stream.send({ type: "games", games: { g1: game } }, { type: "text", text: "This:\n- [[g1|Signal Peak]]" }, { type: "text", text: ": quick" });
    expect(screen.getByRole("link", { name: "Signal Peak" })).toHaveAttribute("href", "/game/g1");
    expect(screen.getByText("30–45 min")).toBeInTheDocument();
    expect(screen.getByText("Never played")).toBeInTheDocument();
    expect(screen.getByText("Quick")).toBeInTheDocument();

    Stream.send({ type: "end", status: "done" });
    expect(screen.getByText("The answer is here.")).toBeInTheDocument();
    expect(Stream.all[0].close).toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.getByText("Quick")).toBeInTheDocument();
  });

  it("starts from the text so far after the connection was lost", async () => {
    vi.useFakeTimers();
    stubFetch({ "GET /api/chats/c1": response({ chat: chat("running", "Half") }) });
    showChat(chat("running"));
    Stream.send({ type: "text", text: "Half of" });
    await act(async () => {
      Stream.all[0].onerror?.();
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(Stream.all).toHaveLength(2);
    Stream.send({ type: "answer", message: { id: "a1", role: "assistant", text: "Half of it", status: "running" } });
    expect(screen.getByText("Half of it")).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("reads the chat when the end came out of sight", async () => {
    stubFetch({ "GET /api/chats/c1": response({ chat: chat("done", "All of it") }) });
    showChat(chat("running"));
    Stream.send({ type: "text", text: "All" });
    act(() => Stream.all[0].onerror?.());
    expect(await screen.findByText("All of it")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
  });

  it("asks the page again when the chat was deleted elsewhere", async () => {
    stubFetch({ "GET /api/chats/c1": failure("Chat not found", 404) });
    showChat(chat("running"));
    act(() => Stream.all[0].onerror?.());
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("keeps what is typed while a question is on its way", async () => {
    let arrive: (answer: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((resolve) => (arrive = resolve))
        : Promise.resolve(response({ chat: chat("running") }))
    ));
    showChat(chat("done", "Yes"));
    write("First");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    write("Second");
    await act(async () => arrive(response({ chatId: "c1" }, 202)));
    expect(await screen.findByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(field()).toHaveValue("Second");
  });

  it("stops the answer", async () => {
    const fetchMock = stubFetch({ "POST /api/chats/c1/stop": response({ chat: chat("stopped", "Half") }) });
    showChat(chat("running"));
    Stream.send({ type: "text", text: "Hal" });
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Stopped.")).toBeInTheDocument();
    expect(posted(fetchMock)[0][0]).toBe("/api/chats/c1/stop");
  });

  it("asks the last question again when its answer failed", async () => {
    const fetchMock = stubFetch({
      "POST /api/chats": response({ chatId: "c1" }, 202),
      "GET /api/chats/c1": response({ chat: chat("running") }),
    });
    showChat(chat("failed"));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(posted(fetchMock)).toEqual([["/api/chats", { retry: "a1", chatId: "c1" }]]);
  });

  it("tells only an admin about the key", () => {
    const { unmount } = showChat(chat("setup"));
    expect(screen.getByText(/Tell an admin/)).toBeInTheDocument();
    unmount();
    showChat(chat("setup"), true);
    expect(screen.getByText(/key, or it has no credit/)).toBeInTheDocument();
  });

  it("archives at once, with a way back", async () => {
    const fetchMock = stubFetch();
    showChat(chat());
    await menuItem("Archive");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/ask"));
    const [, { action }] = vi.mocked(toast).mock.calls[0] as unknown as [string, { action: { onClick: () => void } }];
    await act(async () => action.onClick());
    const bodies = fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH").map(([, init]) => init?.body);
    expect(bodies).toEqual(['{"archived":true}', '{"archived":false}']);
  });

  it("deletes only after asking, and leaves the page", async () => {
    const fetchMock = stubFetch();
    showChat(chat());
    await menuItem("Delete chat");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Delete chat" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/ask"));
    expect(fetchMock.mock.calls[0]).toEqual(["/api/chats/c1", expect.objectContaining({ method: "DELETE" })]);
  });
});

describe("a chat about one game", () => {
  const about = { game: { id: "g1", name: "Glass Orchard", image: null } };
  const book = { id: "b1", name: "Rules", language: "en", pageCount: 4, source: null };

  it("opens the words of a page, with the way to it", () => {
    showChat({ ...chat("done", "Seven. [[rule:b1:2|Deal seven cards]]\n[[house:|We deal six]]\n[[unsure:|]]"), ...about, rulebooks: [book] });
    expect(screen.getByRole("heading", { name: "Glass Orchard" })).toBeInTheDocument();
    expect(screen.queryByText("“Deal seven cards”")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Page 2 of the rulebook" }));
    expect(screen.getByText("“Deal seven cards”")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/api/rulebooks/b1/file#page=2");
    expect(screen.getByText("Your house rule").parentElement).toHaveTextContent("We deal six");
    expect(screen.getByText("Not confirmed in the rulebook")).toBeInTheDocument();
  });

  it("has no way to a page of a rulebook deleted since", () => {
    showChat({ ...chat("done", "Seven. [[rule:b1:2|Deal seven cards]]"), ...about });
    fireEvent.click(screen.getByRole("button", { name: "Page 2 of the rulebook" }));
    expect(screen.queryByRole("link", { name: "Open" })).not.toBeInTheDocument();
  });

  it("offers to add a rulebook to those who may, and other questions to all", async () => {
    const fetchMock = stubFetch({ "POST /api/chats": response({ chatId: "c1" }, 202), "GET /api/chats/c1": response({ chat: chat() }) });
    const without = { ...chat("done", "It has none.\n[[norules:|]]"), ...about };
    const { unmount } = show(<ChatClient chat={without} isAdmin={false} canEdit />);
    expect(screen.getByRole("link", { name: "Add rulebook" })).toHaveAttribute("href", "/ask/rulebooks/g1");
    unmount();
    showChat(without);
    expect(screen.getByText("A collection manager can add one.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Who wins this most?" }));
    await waitFor(() => expect(posted(fetchMock)).toEqual([["/api/chats", { text: "Who wins this most?", chatId: "c1" }]]));
  });

  it("begins on a page of its own", async () => {
    const fetchMock = stubFetch({ "POST /api/chats": response({ chatId: "c2" }, 202) });
    show(<AskGameClient game={about.game} rulebooks={[book]} hasHouseRules chats={[]} isNew={false} canEdit={false} />);
    expect(screen.getByRole("link", { name: /Rulebook/ })).toHaveAttribute("href", "/api/rulebooks/b1/file");
    fireEvent.click(screen.getByRole("button", { name: "How do we set it up?" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/ask/c2"));
    expect(posted(fetchMock)).toEqual([["/api/chats", { text: "How do we set it up?", gameId: "g1" }]]);
  });
});
