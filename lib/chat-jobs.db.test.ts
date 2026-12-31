// @vitest-environment node
// Asking and answering on a real database, with a stand-in for the provider
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createTestDb, type TestDb } from "@/test/db";
import type { AnswerEvent } from "./chat-types";
import type { ProviderEvent, ProviderRequest } from "./chat-provider";

vi.unmock("@/lib/prisma");

const { answer, user } = vi.hoisted(() => ({
  answer: { current: null as unknown as (request: ProviderRequest) => AsyncIterable<ProviderEvent> },
  user: { current: null as { id: string; role: string } | null },
}));
vi.mock("./chat-provider", async (original) => ({
  ...(await original<object>()),
  getChatProvider: () => ({ stream: (request: ProviderRequest) => answer.current(request) }),
}));
vi.mock("@/lib/auth", async () => {
  const { AuthError } = await import("./http-error");
  return {
    requireAuth: async () => {
      if (!user.current) throw new AuthError("Unauthorized");
      return user.current;
    },
  };
});

const END: ProviderEvent = { type: "end", reason: "done", calls: [], output: [], tokens: { input: 100, output: 10 } };

/** A provider that says what the test tells it to, when it does */
function script() {
  const queue: (ProviderEvent | Error)[] = [];
  const requests: ProviderRequest[] = [];
  let wake = () => {};
  answer.current = async function* (request) {
    requests.push(request);
    for (;;) {
      while (!queue.length) await new Promise<void>((resolve) => (wake = resolve));
      const event = queue.shift()!;
      if (event instanceof Error) throw event;
      yield event;
      if (event.type === "end") return;
    }
  };
  const push = (...events: (ProviderEvent | Error)[]) => {
    queue.push(...events);
    wake();
  };
  return { requests, push, say: (text: string) => push({ type: "text", text }) };
}

let db: TestDb;
let jobs: typeof import("./chat-jobs");
let chats: typeof import("./chats");
let routes: {
  list: typeof import("@/app/api/chats/route");
  one: typeof import("@/app/api/chats/[id]/route");
  stop: typeof import("@/app/api/chats/[id]/stop/route");
  stream: typeof import("@/app/api/chats/[id]/stream/route");
};

const MIA = { id: "mia", role: "user" };
const THEO = { id: "theo", role: "admin" };
const request = (method = "GET", body?: unknown, signal?: AbortSignal) =>
  new NextRequest("http://localhost/api/chats", { method, signal, ...(body !== undefined && { body: JSON.stringify(body) }) });
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const leftover = () => db.prisma.$transaction((tx) => chats.addQuestion(tx, "mia", "Hello"));
const lastMessage = async (chatId: string, userId = "mia") => (await chats.getChat(userId, chatId)).messages.at(-1);
const ended = (chatId: string, status: string) =>
  vi.waitFor(async () => expect(await lastMessage(chatId)).toMatchObject({ status }));
const eventsOf = (text: string) =>
  text
    .split("\n\n")
    .filter((part) => part.startsWith("data: "))
    .map((part) => JSON.parse(part.slice(6)) as AnswerEvent);

beforeAll(async () => {
  db = await createTestDb();
  const [list, one, stop, stream] = await Promise.all([
    import("@/app/api/chats/route"),
    import("@/app/api/chats/[id]/route"),
    import("@/app/api/chats/[id]/stop/route"),
    import("@/app/api/chats/[id]/stream/route"),
  ]);
  routes = { list, one, stop, stream };
  [jobs, chats] = await Promise.all([import("./chat-jobs"), import("./chats")]);
  await db.prisma.user.createMany({
    data: [MIA, THEO].map(({ id }) => ({ id, email: `${id}@example.com`, passwordHash: "x" })),
  });
});
afterAll(() => db.cleanup());
beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "sk-invented");
  user.current = MIA;
});
afterEach(async () => {
  await jobs.stopAnswers();
  (globalThis as unknown as { chatJobs: { closing: boolean } }).chatJobs.closing = false;
  await db.prisma.chat.deleteMany();
  await db.prisma.aiUsage.deleteMany();
  await db.prisma.appSetting.deleteMany();
  vi.restoreAllMocks();
});

describe("the games an answer names", () => {
  beforeEach(async () => {
    await db.prisma.game.create({
      data: { id: "g1", name: "Signal Peak", minPlayers: 5, maxPlayers: 8, rating: 7.4, image: "/peak.png" },
    });
    await db.prisma.gamePlay.create({ data: { gameId: "g1", loggedById: "mia", playedAt: new Date("2026-10-02T12:00:00Z") } });
  });
  afterEach(async () => {
    await db.prisma.gamePlay.deleteMany();
    await db.prisma.game.deleteMany();
  });

  it("come before the words that name them, once, and with the chat later", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "What fits?");
    const events: AnswerEvent[] = [];
    jobs.followAnswer(chatId, (event) => events.push(event));
    provider.push({ ...END, calls: [{ id: "call", name: "get_game", arguments: JSON.stringify({ id: "g1" }) }] });
    provider.say("[[g1|x]] or ");
    provider.say("[[g1|x]]");
    await vi.waitFor(() => expect(events.filter(({ type }) => type === "text")).toHaveLength(2));

    const shown = { g1: expect.objectContaining({ image: "/peak.png", rating: 7.4, lastPlayed: "2026-10-02T12:00:00.000Z" }) };
    expect(events.map(({ type }) => type)).toEqual(["answer", "looking", "games", "text", "text"]);
    expect(events[2]).toEqual({ type: "games", games: shown });

    // Someone who joins late
    const late: AnswerEvent[] = [];
    jobs.followAnswer(chatId, (event) => late.push(event));
    expect(late.map(({ type }) => type)).toEqual(["games", "answer"]);

    provider.push(END);
    await ended(chatId, "done");
    const { chat } = await (await routes.one.GET(request(), context(chatId))).json();
    expect(chat.games).toEqual(shown);
  });
});

describe("asking again", () => {
  const again = (chatId: string, retry: unknown) => routes.list.POST(request("POST", { chatId, retry }));

  it("puts the same question in the place of the one that failed", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "What fits?");
    provider.push(END); // Nothing written: failed
    await ended(chatId, "failed");

    expect((await again(chatId, (await lastMessage(chatId))!.id)).status).toBe(202);
    provider.say("This.");
    provider.push(END);
    await ended(chatId, "done");
    expect((await chats.getChat("mia", chatId)).messages.map(({ text }) => text)).toEqual(["What fits?", "This."]);
    expect(provider.requests[1].messages).toEqual([{ role: "user", text: "What fits?" }]);
  });

  it("only takes the last answer, once it failed, of one's own chat", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "What fits?");
    const { id } = (await lastMessage(chatId))!;
    expect((await again(chatId, id)).status).toBe(409); // Running
    provider.say("This.");
    provider.push(END);
    await ended(chatId, "done");
    expect((await again(chatId, id)).status).toBe(409);
    expect((await again(chatId, 5)).status).toBe(400);
    user.current = THEO;
    expect((await again(chatId, id)).status).toBe(404);
    expect((await chats.getChat("mia", chatId)).messages).toHaveLength(2);
  });

  it("keeps the question when a limit refuses it", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "What fits?");
    provider.push(END);
    await ended(chatId, "failed");
    await db.prisma.aiUsage.create({ data: { model: "gpt-6.2-sol", microUsd: 10_000_000 } });
    expect((await again(chatId, (await lastMessage(chatId))!.id)).status).toBe(429);
    expect((await chats.getChat("mia", chatId)).messages.map(({ text }) => text)).toEqual(["What fits?", ""]);
  });
});

describe("asking", () => {
  it("answers at once, writes the answer on its own and counts its cost", async () => {
    const provider = script();
    const response = await routes.list.POST(request("POST", { text: "  What can five of us play?  " }));
    expect(response.status).toBe(202);
    const { chatId } = await response.json();

    // Nobody follows it
    provider.say("The Glass ");
    provider.say("Aviary.");
    provider.push(END);
    await ended(chatId, "done");

    const chat = await chats.getChat("mia", chatId);
    expect(chat.title).toBe("What can five of us play?");
    expect(chat.messages.map(({ role, text }) => [role, text])).toEqual([
      ["user", "What can five of us play?"],
      ["assistant", "The Glass Aviary."],
    ]);
    // 100 in and 10 out with Sol, instead of the most it could have cost
    expect(await db.prisma.aiUsage.findMany()).toMatchObject([{ microUsd: 300, userId: "mia", inputTokens: 100 }]);
  });

  it("sends what was said before, without empty answers", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "First");
    provider.push({ ...END, reason: "cut_off" });
    await ended(chatId, "cut_off");
    await jobs.ask("mia", "Second", { chatId });
    provider.say("Yes.");
    provider.push(END);
    await ended(chatId, "done");
    await jobs.ask("mia", "Third", { chatId });

    expect(provider.requests[2].messages.map(({ text }) => text)).toEqual(["First", "Second", "Yes.", "Third"]);
  });

  it("takes one question at a time from each person, also at the same moment", async () => {
    script();
    const results = await Promise.allSettled([jobs.ask("mia", "One"), jobs.ask("mia", "Two"), jobs.ask("theo", "Three")]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "fulfilled", "rejected"]);
    expect(results[2].status).toBe("fulfilled");
    expect(await chats.getChats("mia")).toHaveLength(1);
  });

  it("leaves nothing behind when a limit refuses it", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "First");
    provider.say("Yes.");
    provider.push(END);
    await ended(chatId, "done");
    await db.prisma.aiUsage.create({ data: { model: "gpt-6.2-sol", microUsd: 10_000_000 } });

    for (const body of [{ text: "New chat" }, { text: "Same chat", chatId }]) {
      const response = await routes.list.POST(request("POST", body));
      expect(response.status).toBe(429);
    }
    expect(await chats.getChats("mia")).toHaveLength(1);
    expect((await chats.getChat("mia", chatId)).messages).toHaveLength(2);
    // Nor does it bring an archived chat back
    await chats.archiveChat("mia", chatId, true);
    await expect(jobs.ask("mia", "Again", { chatId })).rejects.toMatchObject({ status: 429 });
    expect(await chats.getChats("mia")).toEqual([]);
    expect(jobs.followAnswer(chatId, () => {})).toBeNull();
    expect(provider.requests).toHaveLength(1);
  });

  it.each([{ text: "" }, { text: "   " }, { text: 5 }, {}, { text: "a".repeat(2001) }, { text: "Hi", chatId: 5 }])(
    "refuses %j",
    async (body) => {
      expect((await routes.list.POST(request("POST", body))).status).toBe(400);
    }
  );
});

describe("how an answer ends", () => {
  it("keeps what was written when the reader stops it", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "Tell me a lot");
    provider.say("Half");
    await vi.waitFor(() => {
      let text = "";
      jobs.followAnswer(chatId, (event) => event.type === "answer" && (text = event.message.text))?.();
      expect(text).toBe("Half");
    });

    const response = await routes.stop.POST(request("POST"), context(chatId));
    expect((await response.json()).chat.messages.at(-1)).toMatchObject({ text: "Half", status: "stopped" });
    expect(provider.requests[0].signal.aborted).toBe(true);
    // It may have been billed: it keeps counting at its most
    expect((await db.prisma.aiUsage.findFirstOrThrow()).microUsd).toBeGreaterThan(120_000);
    // And the next question can come
    await jobs.ask("mia", "Shorter", { chatId });
  });

  it("fails without telling the log what was asked", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const provider = script();
    const { chatId } = await jobs.ask("mia", "A private question");
    provider.say("Half");
    provider.push(new Error("Connection lost"));
    await ended(chatId, "failed");
    expect(await lastMessage(chatId)).toMatchObject({ text: "Half" });
    expect(JSON.stringify(log.mock.calls)).toContain("Connection lost");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private");
  });

  it("costs nothing when the provider turned it down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { ProviderError } = await import("./chat-provider");
    const provider = script();
    const { chatId } = await jobs.ask("mia", "Hello");
    provider.push(new ProviderError("Wrong key", "setup", false));
    await ended(chatId, "setup");
    expect(await db.prisma.aiUsage.count()).toBe(0);
  });

  it("can be stopped or deleted while it is being set up", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "First");
    provider.say("Yes.");
    provider.push(END);
    await ended(chatId, "done");

    const asking = jobs.ask("mia", "Second", { chatId });
    await vi.waitFor(() => expect(jobs.followAnswer(chatId, () => {})).not.toBeNull(), { interval: 1 });
    await Promise.all([asking, jobs.stopAnswer(chatId)]);
    expect(await lastMessage(chatId)).toMatchObject({ status: "stopped" });

    // Also before its job is known
    const transaction = db.prisma.$transaction.bind(db.prisma) as (run: unknown) => Promise<unknown>;
    let stopping: Promise<void> | undefined;
    vi.spyOn(db.prisma, "$transaction").mockImplementationOnce(((run: unknown) => {
      const saving = transaction(run);
      expect(jobs.followAnswer(chatId, () => {})).toBeNull();
      stopping = jobs.stopAnswer(chatId);
      return saving;
    }) as never);
    await jobs.ask("mia", "Third", { chatId });
    await stopping;
    expect(await lastMessage(chatId)).toMatchObject({ status: "stopped" });

    // Refused if the deletion comes first, ended if it comes second
    const [asked] = await Promise.allSettled([
      jobs.ask("mia", "Fourth", { chatId }),
      chats.deleteChat("mia", chatId).then(() => jobs.stopAnswer(chatId)),
    ]);
    if (asked.status === "rejected") expect(asked.reason).toMatchObject({ status: 404 });
    expect(jobs.followAnswer(chatId, () => {})).toBeNull();
  });

  it("goes on when a save on the way fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
    const provider = script();
    const { chatId } = await jobs.ask("mia", "Hello");
    const save = vi.spyOn(db.prisma.chatMessage, "updateMany").mockRejectedValueOnce(new Error("busy"));
    vi.setSystemTime(Date.now() + 2000);
    provider.say("All ");
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    provider.say("of it");
    provider.push(END);
    await ended(chatId, "done");
    vi.useRealTimers();
    expect(await lastMessage(chatId)).toMatchObject({ text: "All of it" });
  });

  it("left as running by a failed save, can be stopped to ask again", async () => {
    script();
    const { chatId } = await leftover();
    await expect(jobs.ask("mia", "Again")).rejects.toMatchObject({ status: 409 });
    await jobs.stopAnswer(chatId);
    await jobs.ask("mia", "Again");
  });

  it("ends when its reader is deleted", async () => {
    const provider = script();
    await jobs.ask("mia", "Hello");
    await jobs.stopAnswersOf("theo");
    expect(provider.requests[0].signal.aborted).toBe(false);
    await jobs.stopAnswersOf("mia");
    expect(provider.requests[0].signal.aborted).toBe(true);
  });

  it("fails when the provider ends without saying so", async () => {
    answer.current = async function* () {
      yield { type: "text", text: "Half" };
    };
    const { chatId } = await jobs.ask("mia", "Hello");
    await ended(chatId, "failed");
  });

  it("is interrupted by a shutdown, which then takes no more questions", async () => {
    script();
    const { chatId } = await jobs.ask("mia", "Hello");
    await jobs.stopAnswers();
    expect(await lastMessage(chatId)).toMatchObject({ status: "interrupted" });
    await expect(jobs.ask("mia", "Again")).rejects.toMatchObject({ status: 503 });
  });

  it("is interrupted at the next start after a crash", async () => {
    const { chatId } = await leftover();
    await jobs.interruptLeftovers();
    expect(await lastMessage(chatId)).toMatchObject({ status: "interrupted" });
  });
});

describe("looking things up", () => {
  const lookUp = (name: string, input: object): ProviderEvent => ({
    ...END,
    calls: [{ id: "call", name, arguments: JSON.stringify(input) }],
    output: [{ secret: "for the provider" }],
  });

  it("gives the model what it asked for, counts each request, and links only real games", async () => {
    await db.prisma.game.create({ data: { id: "7", name: "The Glass Aviary" } });
    const provider = script();
    const { chatId } = await jobs.ask("mia", "What is it?");
    const seen: AnswerEvent[] = [];
    jobs.followAnswer(chatId, (event) => seen.push(event));
    provider.push(lookUp("get_game", { id: "7" }));
    await vi.waitFor(() => expect(provider.requests).toHaveLength(2));

    const [step] = provider.requests[1].steps;
    expect(step.output).toEqual([{ secret: "for the provider" }]);
    expect(step.results).toEqual([{ id: "call", output: expect.stringContaining("The Glass Aviary") }]);
    provider.say("Try [[7|the bird one]] or [[8|Made Up]].");
    provider.push(END);
    await ended(chatId, "done");
    expect(await lastMessage(chatId)).toMatchObject({ text: "Try [[7|The Glass Aviary]] or Made Up." });
    expect(seen.map(({ type }) => type)).toEqual(["answer", "looking", "games", "text", "end"]);
    expect(await db.prisma.aiUsage.findMany()).toMatchObject([{ microUsd: 300 }, { microUsd: 300 }]);
    await db.prisma.game.deleteMany();
  });

  it("stops when the month's limit is reached on the way, and keeps what is written", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "A lot");
    provider.say("First, ");
    await db.prisma.aiUsage.create({ data: { model: "gpt-6.2-sol", microUsd: 10_000_000 } });
    provider.push(lookUp("get_lists", {}));
    await ended(chatId, "limit");
    expect(await lastMessage(chatId)).toMatchObject({ text: "First, " });
    expect(provider.requests).toHaveLength(1);
  });

  it("counts nothing for a request that a stop came before", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "Hello");
    const stopped = new Promise<void>((resolve) =>
      jobs.followAnswer(chatId, (event) => event.type === "looking" && resolve(jobs.stopAnswer(chatId)))
    );
    provider.push(lookUp("get_lists", {}));
    await stopped;
    expect(await lastMessage(chatId)).toMatchObject({ status: "stopped" });
    // The lookup may still be ending
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(provider.requests).toHaveLength(1);
    expect(await db.prisma.aiUsage.findMany()).toMatchObject([{ microUsd: 300 }]);
  });

  it("has to answer at some point", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const provider = script();
    const { chatId } = await jobs.ask("mia", "Hello");
    provider.push(...Array.from({ length: 8 }, () => lookUp("nonsense", {})));
    await ended(chatId, "failed");
    expect(provider.requests.map(({ mayUseTools }) => mayUseTools)).toEqual([...Array(7).fill(true), false]);
  });
});

describe("following an answer", () => {
  it("gives what is there, then what is added, then the end", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "Hello");
    provider.say("One");
    await vi.waitFor(async () => {
      const leave = jobs.followAnswer(chatId, (event) => event.type === "answer" && expect(event.message.text).toBe("One"));
      leave?.();
    });

    const response = await routes.stream.GET(request(), context(chatId));
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    provider.say(", two");
    provider.push(END);
    expect(eventsOf(await response.text())).toEqual([
      { type: "answer", message: expect.objectContaining({ text: "One", status: "running" }) },
      { type: "text", text: ", two" },
      { type: "end", status: "done" },
    ]);
    expect((await routes.stream.GET(request(), context(chatId))).status).toBe(204);
  });

  it("goes on when the reader leaves", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "Hello");
    const leaving = new AbortController();
    const response = await routes.stream.GET(request("GET", undefined, leaving.signal), context(chatId));
    const other = await routes.stream.GET(request(), context(chatId));
    leaving.abort();
    await response.text();
    await other.body?.cancel();

    provider.say("Still here");
    provider.push(END);
    await ended(chatId, "done");
    expect(await lastMessage(chatId)).toMatchObject({ text: "Still here" });
  });
});

describe("whose chats", () => {
  it("nobody else reads, follows, changes, continues or deletes a chat, not even an admin", async () => {
    script();
    const { chatId } = await jobs.ask("mia", "Mine");
    user.current = THEO;
    const answers = await Promise.all([
      routes.one.GET(request(), context(chatId)),
      routes.stream.GET(request(), context(chatId)),
      routes.stop.POST(request("POST"), context(chatId)),
      routes.one.PATCH(request("PATCH", { archived: true }), context(chatId)),
      routes.one.DELETE(request("DELETE"), context(chatId)),
      routes.list.POST(request("POST", { text: "Hello", chatId })),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect((await (await routes.list.GET(request())).json()).chats).toEqual([]);
    expect(await lastMessage(chatId)).toMatchObject({ status: "running" });
  });

  it("is off without a key, and for those who may not ask", async () => {
    user.current = null;
    expect((await routes.list.GET(request())).status).toBe(401);
    user.current = MIA;
    await db.prisma.appSetting.create({ data: { key: "ask", value: '{"access":"managers"}' } });
    expect((await routes.list.GET(request())).status).toBe(404);
    user.current = THEO;
    expect((await routes.list.GET(request())).status).toBe(200);
    vi.stubEnv("OPENAI_API_KEY", "");
    expect((await routes.list.GET(request())).status).toBe(404);
  });
});

describe("the archive", () => {
  it("holds chats put there or left alone for 30 days, and gives them back", async () => {
    const day = 24 * 60 * 60 * 1000;
    const add = (id: string, days: number) =>
      db.prisma.chat.create({ data: { id, userId: "mia", title: id, activeAt: new Date(Date.now() - days * day) } });
    await Promise.all([add("new", 1), add("recent", 29), add("old", 31)]);
    const ids = async (archived = false) => (await chats.getChats("mia", archived)).map(({ id }) => id);
    expect(await ids()).toEqual(["new", "recent"]);

    await chats.archiveChat("mia", "new", true);
    expect(await ids(true)).toEqual(["new", "old"]);
    await chats.archiveChat("mia", "old", false);
    expect(await ids()).toEqual(["old", "recent"]);

    // Asking in one brings it back as well
    script();
    await jobs.ask("mia", "Hello", { chatId: "new" });
    expect(await ids()).toEqual(["new", "old", "recent"]);
  });

  it("is not a place for a deleted chat, whose answer ends too", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "Hello");
    expect((await routes.one.DELETE(request("DELETE"), context(chatId))).status).toBe(200);
    expect(provider.requests[0].signal.aborted).toBe(true);
    expect(jobs.followAnswer(chatId, () => {})).toBeNull();
    expect(await db.prisma.chatMessage.count()).toBe(0);
  });
});

describe("a chat about one game", () => {
  beforeEach(async () => {
    await db.prisma.game.createMany({ data: [{ id: "g1", name: "Glass Orchard" }, { id: "g2", name: "Signal Peak" }] });
    await db.prisma.rulebook.create({
      data: {
        id: "b1", gameId: "g1", name: "Rules", pageCount: 1, length: 40, hash: "h",
        pages: { create: { number: 1, text: "Each player draws two cards at the start." } },
      },
    });
    await db.prisma.houseRules.create({ data: { gameId: "g1", text: "Ties are always shared." } });
  });
  afterEach(() => db.prisma.game.deleteMany());
  const RULE = "[[rule:b1:1|Each player draws two cards]]";

  it("sends its rulebook and house rules, and keeps only quotes that are there", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "How many cards?", { gameId: "g1" });
    provider.say("Two. [[p1.1|Each player draws two cards]] [[p1.1|and three coins each]]");
    provider.push(END);
    await ended(chatId, "done");
    expect((await lastMessage(chatId))?.text).toBe(`Two. ${RULE} [[unsure:|]]`);

    const [{ instructions, cacheKey }] = provider.requests;
    expect(instructions).toContain("Each player draws two cards at the start.");
    expect(instructions).toContain("Ties are always shared.");
    expect(cacheKey).toBe("game-g1");
    expect(await chats.openChat("mia", chatId)).toMatchObject({
      game: { id: "g1", name: "Glass Orchard" }, games: {}, rulebooks: [{ id: "b1" }],
    });

    // Stays about it, and the model reads its own earlier quote
    await jobs.ask("mia", "Sure?", { chatId, gameId: "g2" });
    provider.push({ type: "text", text: "Yes" }, END);
    await ended(chatId, "done");
    await vi.waitFor(() => expect(provider.requests).toHaveLength(2));
    expect(provider.requests[1].messages[1].text).toContain("[[p1.1|Each player draws two cards]]");
    expect(provider.requests[1].instructions).toContain("Glass Orchard");
  });

  it("does not guess rules without a rulebook", async () => {
    const provider = script();
    const { chatId } = await jobs.ask("mia", "How many cards?", { gameId: "g2" });
    provider.push({ type: "text", text: "It has none.\n[[norules|]]" }, END);
    await ended(chatId, "done");
    expect((await lastMessage(chatId))?.text).toBe("It has none.\n[[norules:|]]");
    expect(provider.requests[0].instructions).toContain("has no rulebook in the app");
    expect(provider.requests[0].instructions).not.toContain("Each player draws");
  });

  it("is listed with its game, and stays when the game is deleted", async () => {
    const provider = script();
    const response = await routes.list.POST(request("POST", { text: "Hi", gameId: "g1" }));
    const { chatId } = await response.json();
    provider.push({ type: "text", text: "Hello" }, END);
    await ended(chatId, "done");
    expect(await chats.getChats("mia", false, "g1")).toMatchObject([{ id: chatId, game: { id: "g1" } }]);
    expect(await chats.getChats("mia", false, "g2")).toEqual([]);
    await db.prisma.game.delete({ where: { id: "g1" } });
    expect(await chats.openChat("mia", chatId)).toMatchObject({ game: null, rulebooks: [] });
  });

  it("refuses a game that is not there", async () => {
    script();
    await expect(jobs.ask("mia", "Hi", { gameId: "nope" })).rejects.toMatchObject({ status: 404 });
    expect(await db.prisma.chat.count()).toBe(0);
  });
});
