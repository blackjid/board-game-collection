// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProviderEvent, ProviderRequest } from "./chat-provider";
import { openAi } from "./openai";

const request = (extra: Partial<ProviderRequest> = {}): ProviderRequest => ({
  model: "gpt-6.2-sol",
  instructions: "Be kind",
  messages: [{ role: "user", text: "A private question" }],
  steps: [],
  tools: [{ name: "find_games", description: "Search", parameters: { type: "object" } }],
  mayUseTools: true,
  maxOutputTokens: 500,
  cacheKey: "chat",
  signal: new AbortController().signal,
  ...extra,
});

const usage = {
  input_tokens: 100,
  input_tokens_details: { cached_tokens: 40, cache_write_tokens: 20 },
  output_tokens: 9,
};
const tokens = { input: 100, cached: 40, written: 20, output: 9 };

/** The events as OpenAI sends them, cut in awkward places */
function answers(...events: object[]) {
  const bytes = new TextEncoder().encode(
    events.map((event) => `event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`).join("")
  );
  const stream = new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
      controller.close();
    },
  });
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(stream));
}

async function read(extra?: Partial<ProviderRequest>) {
  const events: ProviderEvent[] = [];
  for await (const event of openAi("sk-secret").stream(request(extra))) events.push(event);
  return events;
}

const finished = (type: string, more: object = {}) => ({
  type: `response.${type}`,
  response: { output: [], error: null, incomplete_details: null, usage, ...more },
});

afterEach(() => vi.restoreAllMocks());

describe("openAi", () => {
  it("streams the answer, without what the model says to itself", async () => {
    answers(
      { type: "response.created", response: {} },
      { type: "response.output_item.added", item: { type: "message", id: "a", phase: "commentary" } },
      { type: "response.output_text.delta", item_id: "a", delta: "Let me look" },
      { type: "response.output_item.added", item: { type: "message", id: "b", phase: "final_answer" } },
      { type: "response.output_text.delta", item_id: "b", delta: "Café " },
      { type: "response.output_text.delta", item_id: "b", delta: "🎲" },
      finished("completed")
    );
    expect(await read()).toEqual([
      { type: "text", text: "Café " },
      { type: "text", text: "🎲" },
      { type: "end", reason: "done", calls: [], output: [], tokens },
    ]);
  });

  it("sends what was looked up back as it came, and asks OpenAI to keep nothing", async () => {
    const thinking = { type: "reasoning", encrypted_content: "xyz" };
    const call = { type: "function_call", call_id: "c1", name: "find_games", arguments: "{}" };
    const fetch = answers(finished("completed", { output: [thinking, call] }));
    const [end] = await read({ steps: [{ output: [thinking, call], results: [{ id: "c1", output: "[]" }] }] });
    expect(end).toMatchObject({ calls: [{ id: "c1", name: "find_games", arguments: "{}" }], output: [thinking, call] });

    const sent = JSON.parse(fetch.mock.calls[0][1]!.body as string);
    expect(sent).toMatchObject({ store: false, stream: true, max_output_tokens: 500, tool_choice: "auto" });
    // `instructions` would be billed in full with every question
    expect(sent).not.toHaveProperty("instructions");
    expect(sent.prompt_cache_options).toEqual({ mode: "implicit", ttl: "30m" });
    expect(sent.input).toEqual([
      {
        role: "developer",
        content: [{ type: "input_text", text: "Be kind", prompt_cache_breakpoint: { mode: "explicit" } }],
      },
      { role: "user", content: "A private question" },
      thinking,
      call,
      { type: "function_call_output", call_id: "c1", output: "[]" },
    ]);
  });

  it("tells a cut off answer and a refusal apart, and drops half a call", async () => {
    const half = { type: "function_call", call_id: "c1", name: "find_games", arguments: '{"wo' };
    answers(finished("incomplete", { output: [half], incomplete_details: { reason: "max_output_tokens" } }));
    expect(await read()).toMatchObject([{ reason: "cut_off", calls: [], tokens }]);
    answers(finished("incomplete", { incomplete_details: { reason: "content_filter" } }));
    expect(await read()).toMatchObject([{ reason: "refused" }]);
    answers({ type: "response.refusal.delta", delta: "No" }, finished("completed"));
    expect(await read()).toMatchObject([{ reason: "refused" }]);
  });

  it.each([
    [401, { code: "invalid_api_key" }, "setup"],
    [404, { code: "model_not_found" }, "setup"],
    [429, { code: "credit_balance_exhausted", type: "insufficient_quota" }, "setup"],
    [429, { code: "project_spend_limit_exceeded" }, "setup"],
    [429, { code: "rate_limit_exceeded", type: "tokens" }, "busy"],
    [503, { code: "server_is_overloaded" }, "busy"],
    [400, { code: "context_length_exceeded" }, "failed"],
  ])("%i %j is %s, and cost nothing", async (status, error, expected) => {
    const message = "sk-secret said: A private question";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: { ...error, message } }, { status }));
    const thrown = await read().catch((e) => e);
    expect(thrown).toMatchObject({ status: expected, billed: false });
    expect(thrown.message).toContain(String(status));
    expect(thrown.message).not.toMatch(/private|sk-/);
  });

  it("may have cost something when it broke on the way", async () => {
    answers(finished("failed", { error: { code: "server_error" }, usage: null }));
    await expect(read()).rejects.toMatchObject({ status: "busy", billed: true });
    answers({ type: "response.output_text.delta", item_id: "b", delta: "Half" });
    await expect(read()).rejects.toMatchObject({ status: "busy", billed: true });

    const lost = (code: string) =>
      vi.spyOn(globalThis, "fetch").mockRejectedValue(Object.assign(new TypeError("fetch failed"), { cause: { code } }));
    lost("ECONNRESET");
    await expect(read()).rejects.toMatchObject({ status: "busy", billed: true });
    lost("ENOTFOUND");
    await expect(read()).rejects.toMatchObject({ status: "busy", billed: false });
  });
});
