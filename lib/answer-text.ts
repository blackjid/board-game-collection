/**
 * An answer in blocks, for the screen. The model writes plain text with "- " or
 * "1." lines and marked games (lib/game-marks.ts); any other markup it slips in is
 * shown as words. It must also read well while the answer is half there. Client-safe.
 */
import { splitMarks } from "./game-marks";
import { readRuleMark } from "./rule-marks";

export interface AnswerQuote {
  bookId: string;
  page: number;
  quote: string;
}
export type AnswerPiece = string | { strong: string } | { id: string; name: string } | { rule: AnswerQuote };
export type AnswerBlock =
  | { type: "text"; pieces: AnswerPiece[] }
  /** `start`: it goes on after something between its items */
  | { type: "list"; ordered: boolean; start?: number; items: AnswerPiece[][] }
  | { type: "house"; text: string }
  /** Not confirmed in the rulebook */
  | { type: "unsure" }
  | { type: "norules" }
  /** Games with a line each: shown as cards */
  | { type: "games"; items: { id: string; name: string; why: AnswerPiece[] }[] };

const ITEM = /^\s*(?:[-*•]|(\d+)[.)])(?:\s+(.*))?$/;
/** A game, then why it is there */
const GAME_ITEM = /^\**\[\[([^|[\]]+)\|([^[\]]*)\]\]\**\s*(?:[:.,;–—-]\s*)?\**\s*(.*)$/;

function toPieces(text: string): AnswerPiece[] {
  return splitMarks(text).flatMap((part): AnswerPiece[] => {
    if (typeof part !== "string") {
      const mark = readRuleMark(part.id, part.name);
      if (!mark) return [part];
      return "rule" in mark ? [{ rule: mark.rule }] : [];
    }
    return part
      .split(/\*\*(\S[^*]*)\*\*/)
      .map((words, i) => (i % 2 ? { strong: words } : words.replaceAll("**", "")))
      .filter((piece) => piece !== "");
  });
}

/** The marks of a line that are blocks of their own, below it */
function blocksIn(line: string): AnswerBlock[] {
  return splitMarks(line).flatMap((part): AnswerBlock[] => {
    const mark = typeof part === "string" ? null : readRuleMark(part.id, part.name);
    if (!mark || "rule" in mark) return [];
    if ("house" in mark) return [{ type: "house", text: mark.house }];
    return [{ type: "unsure" in mark ? "unsure" : "norules" }];
  });
}

const capital = (text: string) => text.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());

export function toBlocks(text: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  let paragraph = false;
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      paragraph = false;
      continue;
    }
    const own = blocksIn(line);
    addLine(line);
    if (!own.length) continue;
    paragraph = false;
    // Said once is enough, at the end of what it is about
    for (const block of own) if (block.type === "house" || blocks.at(-1)?.type !== block.type) blocks.push(block);
  }
  return blocks;

  function addLine(line: string) {
    const last = blocks.at(-1);
    const item = ITEM.exec(line);
    if (!item) {
      const pieces = toPieces(line.trim().replace(/^#+\s+/, ""));
      if (!pieces.some((piece) => typeof piece !== "string" || piece.trim())) return;
      if (paragraph && last?.type === "text") last.pieces.push("\n", ...pieces);
      else blocks.push({ type: "text", pieces });
      paragraph = true;
      return;
    }
    paragraph = false;
    // The rest of it is still being written
    if (!item[2]) return;
    const game = GAME_ITEM.exec(item[2]);
    if (game && !game[1].includes(":")) {
      const entry = { id: game[1], name: game[2], why: toPieces(capital(game[3])) };
      if (last?.type === "games") last.items.push(entry);
      else blocks.push({ type: "games", items: [entry] });
      return;
    }
    const pieces = toPieces(item[2]);
    if (!pieces.length) return;
    const ordered = !!item[1];
    if (last?.type === "list" && last.ordered === ordered) last.items.push(pieces);
    else blocks.push({ type: "list", ordered, ...(Number(item[1]) > 1 && { start: Number(item[1]) }), items: [pieces] });
  }
}
