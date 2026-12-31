/** What the app needs from a company that runs language models */
import type { AiModel } from "./ai-models";
import type { Tokens } from "./ai-usage";
import { HttpError } from "./http-error";

export interface ProviderRequest {
  model: AiModel;
  messages: { role: "user" | "assistant"; text: string }[];
  maxOutputTokens: number;
  signal: AbortSignal;
}

export type ProviderEvent =
  | { type: "text"; text: string }
  /** Always the last one */
  | { type: "end"; reason: "done" | "cut_off" | "refused"; tokens: Tokens };

/** Throw this when the provider turned the request down before it cost anything */
export class NotBilledError extends Error {}

export interface ChatProvider {
  /** Errors reach the log: never put the request in their message */
  answer(request: ProviderRequest): AsyncIterable<ProviderEvent>;
}

export function getChatProvider(): ChatProvider {
  // OpenAI comes with the next step (BLK-177)
  throw new HttpError("Asking is not ready yet", 503);
}
