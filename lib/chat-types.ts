// What "Ask" sends to the browser. Client-safe.

/**
 * running: being written. done. stopped: by the reader. interrupted: the server
 * stopped. cut_off: too long. refused: by the provider. failed: anything else.
 */
export type AnswerStatus = "running" | "done" | "stopped" | "interrupted" | "cut_off" | "refused" | "failed";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant";
  text: string;
  status: AnswerStatus;
}

export interface ChatSummary {
  id: string;
  title: string;
  /** ISO date */
  activeAt: string;
}

export interface ChatData extends ChatSummary {
  archived: boolean;
  messages: ChatMessageData[];
}

/** Events of /api/chats/[id]/stream: the answer so far, what is added, how it ended */
export type AnswerEvent =
  | { type: "answer"; message: ChatMessageData }
  | { type: "text"; text: string }
  | { type: "end"; status: AnswerStatus };

export const MAX_QUESTION_LENGTH = 2000;
