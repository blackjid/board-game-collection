/** OpenAI's Responses API: https://developers.openai.com/api/reference/resources/responses */
import { ProviderError, type ChatProvider, type ProviderRequest } from "./chat-provider";

const URL = "https://api.openai.com/v1/responses";

/** Out of credit, or over a limit set at OpenAI: waiting does not help */
const NO_CREDIT = /credit|quota|spend_limit|usage_limit/;
/** The request never left */
const NOT_SENT = new Set(["ENOTFOUND", "ECONNREFUSED", "EAI_AGAIN"]);

type Item = { type: string; id?: string; phase?: string; call_id?: string; name?: string; arguments?: string };

interface StreamEvent {
  type: string;
  item?: Item;
  item_id?: string;
  delta?: string;
  code?: string;
  response?: {
    output: Item[];
    error: { code?: string } | null;
    incomplete_details: { reason?: string } | null;
    usage: {
      input_tokens: number;
      input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
      output_tokens: number;
    } | null;
  };
}

const body = (request: ProviderRequest) => ({
  model: request.model,
  input: [
    // Not as `instructions`: those are billed in full each time. After the mark, the
    // same beginning costs a twentieth, also for another question about that game
    {
      role: "developer",
      content: [{ type: "input_text", text: request.instructions, prompt_cache_breakpoint: { mode: "explicit" } }],
    },
    ...request.messages.map(({ role, text }) => ({ role, content: text })),
    ...request.steps.flatMap(({ output, results }) => [
      ...output,
      ...results.map(({ id, output }) => ({ type: "function_call_output", call_id: id, output })),
    ]),
  ],
  tools: request.tools.map((tool) => ({ type: "function", strict: true, ...tool })),
  tool_choice: request.mayUseTools ? "auto" : "none",
  reasoning: { effort: "low" },
  max_output_tokens: request.maxOutputTokens,
  prompt_cache_key: request.cacheKey,
  prompt_cache_options: { mode: "implicit", ttl: "30m" },
  // Not kept at OpenAI to be read again
  store: false,
  stream: true,
});

/** Its own message may quote the request, so only status and code are told */
async function refusal(response: Response): Promise<ProviderError> {
  const { error } = (await response.json().catch(() => ({}))) as { error?: { code?: string; type?: string } };
  const { status } = response;
  const code = String(error?.code ?? error?.type ?? "no code");
  const says = `OpenAI answered ${status} (${code.slice(0, 60)})`;
  if ([401, 403, 404].includes(status)) return new ProviderError(says, "setup", false);
  if (status === 429) {
    const credit = NO_CREDIT.test(`${error?.code} ${error?.type}`);
    return new ProviderError(says, credit ? "setup" : "busy", false);
  }
  return new ProviderError(says, status >= 500 ? "busy" : "failed", false);
}

async function* readEvents(stream: AsyncIterable<Uint8Array>): AsyncGenerator<StreamEvent> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const bytes of stream) {
    rest += decoder.decode(bytes, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop()!;
    // Each event is one line of JSON; its name is in there as well
    for (const line of lines) {
      if (line.startsWith("data: {")) yield JSON.parse(line.slice(6)) as StreamEvent;
    }
  }
}

export const openAi = (key: string): ChatProvider => ({
  async *stream(request) {
    let response: Response;
    try {
      response = await fetch(URL, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(body(request)),
        signal: request.signal,
      });
    } catch (error) {
      if (request.signal.aborted) throw error;
      const code = String((error as { cause?: { code?: string } }).cause?.code ?? "no code");
      throw new ProviderError(`OpenAI could not be reached (${code})`, "busy", !NOT_SENT.has(code));
    }
    if (!response.ok || !response.body) throw await refusal(response);

    /** What it says to itself between lookups is not the answer */
    const asides = new Set<string>();
    let refused = false;
    for await (const event of readEvents(response.body)) {
      switch (event.type) {
        case "response.output_item.added":
          if (event.item?.phase === "commentary" && event.item.id) asides.add(event.item.id);
          break;
        case "response.output_text.delta":
          if (event.delta && !asides.has(event.item_id ?? "")) yield { type: "text", text: event.delta };
          break;
        case "response.refusal.delta":
          refused = true;
          break;
        case "response.completed":
        case "response.incomplete": {
          const { output, usage, incomplete_details } = event.response!;
          const complete = event.type === "response.completed";
          if (incomplete_details?.reason === "content_filter") refused = true;
          if (!usage) throw new ProviderError("OpenAI did not say what the answer used");
          yield {
            type: "end",
            reason: refused ? "refused" : complete ? "done" : "cut_off",
            // A call that was cut off may lack half of its arguments
            calls: complete
              ? output
                  .filter((item) => item.type === "function_call")
                  .map((item) => ({ id: item.call_id!, name: item.name!, arguments: item.arguments ?? "" }))
              : [],
            output,
            tokens: {
              input: usage.input_tokens,
              cached: usage.input_tokens_details?.cached_tokens,
              written: usage.input_tokens_details?.cache_write_tokens,
              output: usage.output_tokens,
            },
          };
          return;
        }
        case "response.failed":
        case "error": {
          const code = String(event.response?.error?.code ?? event.code ?? "no code");
          const busy = /rate_limit|overloaded|server_error/.test(code);
          throw new ProviderError(
            `OpenAI stopped the answer (${code.slice(0, 60)})`,
            NO_CREDIT.test(code) ? "setup" : busy ? "busy" : "failed"
          );
        }
      }
    }
    throw new ProviderError("OpenAI's answer ended too early", "busy");
  },
});
