// What "Ask" sends to the browser. Client-safe.
import type { PlayerCounts } from "./player-count";
import type { RulebookData } from "./rulebook-types";

/**
 * running: being written. done. stopped: by the reader. interrupted: the server
 * stopped. cut_off: too long. refused: by the provider. setup: the key or its
 * credit, for an admin. busy: the provider, for now. limit: this month's, reached
 * on the way. failed: anything else.
 */
export type AnswerStatus =
  | "running"
  | "done"
  | "stopped"
  | "interrupted"
  | "cut_off"
  | "refused"
  | "setup"
  | "busy"
  | "limit"
  | "failed";

/** What an answer is looking at before it goes on */
export type LookingAt = "games" | "lists" | "plays" | "statistics" | "players";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant";
  /** A game in it is written [[id|name]]: lib/game-marks.ts. Rules: lib/rule-marks.ts */
  text: string;
  status: AnswerStatus;
}

/** What an answer shows of a game it names */
export interface AnswerGame {
  image: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  playerCounts: PlayerCounts | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  rating: number | null;
  /** ISO date; null when it never was */
  lastPlayed: string | null;
}
/** By game id */
export type AnswerGames = Record<string, AnswerGame>;

/** The one a chat is about */
export interface ChatGame {
  id: string;
  name: string;
  image: string | null;
}

export interface ChatSummary {
  id: string;
  title: string;
  /** Null: about all games */
  game: ChatGame | null;
  /** ISO date */
  activeAt: string;
}

export interface ChatData extends ChatSummary {
  archived: boolean;
  messages: ChatMessageData[];
}

/** A chat as its page shows it */
export interface OpenChat extends ChatData {
  games: AnswerGames;
  /** Of the game it is about: a quote can be from one deleted since */
  rulebooks: RulebookData[];
}

/** Events of /api/chats/[id]/stream: the answer so far, what is added, how it ended.
 * The games of a text come before it */
export type AnswerEvent =
  | { type: "answer"; message: ChatMessageData }
  | { type: "games"; games: AnswerGames }
  | { type: "text"; text: string }
  | { type: "looking"; at: LookingAt }
  | { type: "end"; status: AnswerStatus };

export const MAX_QUESTION_LENGTH = 2000;
