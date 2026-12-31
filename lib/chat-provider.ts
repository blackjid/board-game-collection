/** What the app needs from a company that runs language models */
import type { AiModel } from "./ai-models";
import type { Tokens } from "./ai-usage";
import type { AnswerStatus } from "./chat-types";
import { getAiKey } from "./ai-key";
import { HttpError } from "./http-error";
import { openAi } from "./openai";

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON schema of an object. Every property is required; optional ones allow null */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** JSON, as the model wrote it */
  arguments: string;
}

/** One request of an answer: the model wanted to look things up, and got this */
export interface ProviderStep {
  /** What the provider sent, for it to read again. Nobody else looks inside */
  output: unknown[];
  results: { id: string; output: string }[];
}

export interface ProviderRequest {
  model: AiModel;
  instructions: string;
  messages: { role: "user" | "assistant"; text: string }[];
  steps: ProviderStep[];
  tools: ToolDefinition[];
  /** False: it has to answer with what it knows by now */
  mayUseTools: boolean;
  /** The model's thinking included */
  maxOutputTokens: number;
  /** Requests with the same one begin alike */
  cacheKey: string;
  signal: AbortSignal;
}

export type ProviderEvent =
  | { type: "text"; text: string }
  /** Always the last one. With `calls` the answer goes on in another request */
  | {
      type: "end";
      reason: "done" | "cut_off" | "refused";
      calls: ToolCall[];
      output: unknown[];
      tokens: Tokens;
    };

export class ProviderError extends Error {
  constructor(
    /** Goes to the log: never quote the request or the key */
    message: string,
    readonly status: AnswerStatus = "failed",
    /** False when it certainly cost nothing */
    readonly billed = true
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface ChatProvider {
  stream(request: ProviderRequest): AsyncIterable<ProviderEvent>;
}

export function getChatProvider(): ChatProvider {
  const key = getAiKey();
  if (!key) throw new HttpError("Not found", 404);
  return openAi(key);
}
