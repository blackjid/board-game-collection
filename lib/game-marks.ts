import { beginsRuleMark } from "./rule-marks";

/**
 * Games in an answer are written [[id|name]], so that they can be shown as links.
 * The model writes them too, but only those it was really given stay, under the
 * name the app knows: anything else becomes plain words. Client-safe.
 */
const MARK = /\[\[([^|[\]]+)\|([^[\]]*)\]\]/g;
/** Longer than any mark: then it is just text */
const LONGEST = 300;
/** The same where rules are quoted: house rules have up to 4000 characters */
const LONGEST_QUOTE = 5000;

/** The text in parts: words, and the games between them */
export function splitMarks(text: string): (string | { id: string; name: string })[] {
  const parts: (string | { id: string; name: string })[] = [];
  let end = 0;
  for (const match of text.matchAll(MARK)) {
    if (match.index > end) parts.push(text.slice(end, match.index));
    parts.push({ id: match[1], name: match[2] });
    end = match.index + match[0].length;
  }
  if (end < text.length) parts.push(text.slice(end));
  return parts;
}

/** Brackets would end a mark early */
const clean = (name: string) => name.replace(/[[\]|]/g, " ").replace(/\s+/g, " ").trim();

/** Unchecked words must not make up a mark, not even together with what follows */
const plain = (text: string) => text.replace(/[[\]]/g, "");

/** Checks an answer as it comes in, in pieces of any size */
export class GameMarks {
  private known = new Map<string, string>();
  private held = "";

  /** `check` answers what a mark that is no game becomes, null for a game */
  constructor(private readonly checkOther?: (id: string, words: string) => string | null) {}

  /** A game the model was told about */
  add(id: string, name: string) {
    this.known.set(id, clean(name));
  }

  /** Those in an earlier answer were checked then */
  addFrom(answer: string) {
    for (const part of splitMarks(answer)) if (typeof part !== "string" && !part.id.includes(":")) this.add(part.id, part.name);
  }

  /** What of the text so far can be shown */
  push(text: string): string {
    this.held += text;
    let shown = "";
    for (;;) {
      const start = this.held.indexOf("[[");
      if (start < 0) {
        // Half a mark may be on its way
        const keep = this.held.endsWith("[") ? 1 : 0;
        shown += this.held.slice(0, this.held.length - keep);
        this.held = this.held.slice(this.held.length - keep);
        return shown;
      }
      shown += this.held.slice(0, start);
      this.held = this.held.slice(start);
      const end = this.held.indexOf("]]");
      if (end < 0) {
        if (this.held.length < (this.checkOther ? LONGEST_QUOTE : LONGEST)) return shown;
        shown += plain(this.held);
        this.held = "";
        return shown;
      }
      shown += this.check(this.held.slice(2, end));
      this.held = this.held.slice(end + 2);
    }
  }

  /** The text is over: the name of a mark that was cut off, or a last bracket */
  end(): string {
    const { held } = this;
    this.held = "";
    if (!held.startsWith("[[")) return held;
    // Half a quote is none
    if (this.checkOther && beginsRuleMark(held.slice(2).split("|")[0].trim())) return "";
    // Without a name yet, a number is only an id
    return held.includes("|") ? plain(held.split("|").slice(1).join(" ")) : plain(held).replace(/^\d+$/, "");
  }

  private check(inside: string): string {
    const [id, ...words] = inside.split("|");
    const other = this.checkOther?.(id.trim(), clean(words.join(" ")));
    if (other) return other;
    const name = this.known.get(id.trim());
    return name ? `[[${id.trim()}|${name}]]` : plain(words.join(" ").trim() || id);
  }
}
