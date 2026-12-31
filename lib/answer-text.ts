/**
 * An answer in blocks, for the screen. The model writes plain text with "- " or
 * "1." lines and marked games (lib/game-marks.ts); any other markup it slips in is
 * shown as words. It must also read well while the answer is half there. Client-safe.
 */
import { splitMarks } from "./game-marks";

export type AnswerPiece = string | { strong: string } | { id: string; name: string };
export type AnswerBlock =
  | { type: "text"; pieces: AnswerPiece[] }
  | { type: "list"; ordered: boolean; items: AnswerPiece[][] }
  /** Games with a line each: shown as cards */
  | { type: "games"; items: { id: string; name: string; why: AnswerPiece[] }[] };

const ITEM = /^\s*(?:[-*•]|(\d+)[.)])(?:\s+(.*))?$/;
/** A game, then why it is there */
const GAME_ITEM = /^\**\[\[([^|[\]]+)\|([^[\]]*)\]\]\**\s*(?:[:.,;–—-]\s*)?\**\s*(.*)$/;

function toPieces(text: string): AnswerPiece[] {
  return splitMarks(text).flatMap((part): AnswerPiece[] => {
    if (typeof part !== "string") return [part];
    return part
      .split(/\*\*(\S[^*]*)\*\*/)
      .map((words, i) => (i % 2 ? { strong: words } : words.replaceAll("**", "")))
      .filter((piece) => piece !== "");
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
    const last = blocks.at(-1);
    const item = ITEM.exec(line);
    if (!item) {
      const words = line.trim().replace(/^#+\s+/, "");
      if (paragraph && last?.type === "text") last.pieces.push("\n", ...toPieces(words));
      else blocks.push({ type: "text", pieces: toPieces(words) });
      paragraph = true;
      continue;
    }
    paragraph = false;
    // The rest of it is still being written
    if (!item[2]) continue;
    const game = GAME_ITEM.exec(item[2]);
    if (game) {
      const entry = { id: game[1], name: game[2], why: toPieces(capital(game[3])) };
      if (last?.type === "games") last.items.push(entry);
      else blocks.push({ type: "games", items: [entry] });
      continue;
    }
    const ordered = !!item[1];
    if (last?.type === "list" && last.ordered === ordered) last.items.push(toPieces(item[2]));
    else blocks.push({ type: "list", ordered, items: [toPieces(item[2])] });
  }
  return blocks;
}
