/**
 * What an answer says about the rules is marked, as its games are (lib/game-marks.ts).
 * The model writes [[p1.4|exact words]] for page 4 of the first rulebook, [[house|exact
 * words]], [[unsure|]] and [[norules|]]. Only words that are really there stay a quote,
 * with the book's id: [[rule:<id>:4|words]]. No game's id has a colon. Client-safe.
 */
export type RuleMark =
  | { rule: { bookId: string; page: number; quote: string } }
  | { house: string }
  /** The rulebook does not say this, or not in those words */
  | { unsure: true }
  /** Asked about rules without a rulebook */
  | { noRules: true };

const SAVED = /^rule:([^:]+):(\d+)$/;

/** Null for a game */
export function readRuleMark(id: string, words: string): RuleMark | null {
  const rule = SAVED.exec(id);
  if (rule) return { rule: { bookId: rule[1], page: Number(rule[2]), quote: words } };
  if (id === "house:") return { house: words };
  if (id === "unsure:") return { unsure: true };
  if (id === "norules:") return { noRules: true };
  return null;
}

/** What rules questions are answered from */
export interface GameRules {
  books: { id: string; name: string; language: string | null; pages: { number: number; text: string }[] }[];
  houseRules: string | null;
}

/** Letters and numbers only: line breaks, hyphens and quotation marks differ */
const bare = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Fewer could be anywhere */
const SHORTEST = 6;
/** Letters that "..." may leave out. They are shown all the same */
const LONGEST_GAP = 200;

const IN_WORD = /[\p{L}\p{N}]/u;
/** Written without spaces: a quote may begin anywhere */
const NO_SPACES = /[\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Thai}]/u;

/** Where each letter of `bare(text)` is in the text */
function lettersOf(text: string) {
  const at: number[] = [];
  let letters = "";
  let i = 0;
  for (const character of text) {
    const plain = bare(character);
    for (let n = 0; n < plain.length; n++) at.push(i);
    letters += plain;
    i += character.length;
  }
  return { letters, at };
}

/**
 * The text's own words for a quote, whole, or null when it does not say this. Never
 * the model's: it may leave out a "not", or turn a minus into a plus.
 */
function findQuote(text: string, parts: string[]): string | null {
  const { letters, at } = lettersOf(text);
  /** Whether this letter goes on the word of the one before it */
  const isInside = (i: number) => {
    if (i <= 0 || i >= at.length || NO_SPACES.test(letters[i - 1] + letters[i])) return false;
    return at[i] === at[i - 1] || IN_WORD.test(text[at[i] - 1]);
  };
  const find = (part: string, from: number, until: number) => {
    for (let i = letters.indexOf(part, from); i >= 0 && i <= until; i = letters.indexOf(part, i + 1)) {
      if (!isInside(i) && !isInside(i + part.length)) return i;
    }
    return -1;
  };
  for (let start = find(parts[0], 0, Infinity); start >= 0; start = find(parts[0], start + 1, Infinity)) {
    let end = start + parts[0].length;
    for (const part of parts.slice(1)) {
      const next = find(part, end, end + LONGEST_GAP);
      end = next < 0 ? -1 : next + part.length;
      if (end < 0) break;
    }
    if (end < 0) continue;
    // With the sign before a number, and the full stop
    const before = /[^\s\p{L}\p{N}]*$/u.exec(text.slice(0, at[start]))![0].length;
    const last = at[end - 1] + String.fromCodePoint(text.codePointAt(at[end - 1])!).length;
    const after = /^[^\s\p{L}\p{N}]*/u.exec(text.slice(last))![0].length;
    return text
      .slice(at[start] - before, last + after)
      .replace(/(\p{Ll})-\n(?=\p{Ll})/gu, "$1")
      .replace(/[[\]|\s]+/g, " ")
      .trim();
  }
  return null;
}

const UNSURE = "[[unsure:|]]";

/** Begins like a mark about rules: nothing of it is shown before it is checked */
export const beginsRuleMark = (id: string) =>
  /^p[\d.]*$/i.test(id) || (!!id && ["house", "unsure", "norules"].some((word) => word.startsWith(id)));

/**
 * Checks what the model marked. Answers the mark to save, or null when it is not
 * about rules. Give a new one to every answer: it keeps the pages it has read.
 */
export function ruleChecker({ books, houseRules }: GameRules) {
  type Place = { book: GameRules["books"][number]; number: number; text: string };
  const pages: Place[] = books.flatMap((book) => book.pages.map((page) => ({ book, ...page })));
  // A sentence may go on overleaf: it is on the page where it begins
  const pairs = pages.flatMap((page, i): Place[] =>
    pages[i + 1]?.book === page.book ? [{ ...page, text: `${page.text}\n${pages[i + 1].text}` }] : []
  );
  const letters = new Map<Place, string>();
  const lettersIn = (place: Place) => {
    if (!letters.has(place)) letters.set(place, bare(place.text));
    return letters.get(place)!;
  };

  return (id: string, words: string): string | null => {
    if (id === "unsure") return UNSURE;
    if (id === "norules") return books.length ? UNSURE : "[[norules:|]]";
    const isPage = /^p[\d.,\s–-]+$/i.test(id);
    if (!isPage && id !== "house") return null;

    const parts = words.split(/\.{3}|…/).map(bare).filter(Boolean);
    const length = parts.join("").length;
    if (length < (NO_SPACES.test(words) ? SHORTEST / 2 : SHORTEST)) return UNSURE;
    if (!isPage) {
      const own = houseRules && findQuote(houseRules, parts);
      return own ? `[[house:|${own}]]` : UNSURE;
    }

    // The page it names first, then any other: it miscounts more often than it misquotes
    const [, book, number] = /^p(?:(\d+)\.)?(\d+)/i.exec(id) ?? [];
    const isNamed = (place: Place) => place.book === books[Number(book ?? 1) - 1] && place.number === Number(number);
    for (const places of [pages.filter(isNamed), pages, pairs.filter(isNamed), pairs]) {
      for (const place of places) {
        if (!parts.every((part) => lettersIn(place).includes(part))) continue;
        const own = findQuote(place.text, parts);
        if (own) return `[[rule:${place.book.id}:${place.number}|${own}]]`;
      }
    }
    return UNSURE;
  };
}

/** An earlier answer as the model wrote it: it does not know the books' ids */
export function forModel(answer: string, { books }: GameRules) {
  return answer
    .replace(/\[\[rule:([^:\]|]+):(\d+)\|([^[\]]*)\]\]/g, (_, id: string, page: string, words: string) => {
      const book = books.findIndex((book) => book.id === id);
      return book < 0 ? "" : `[[p${book + 1}.${page}|${words}]]`;
    })
    .replace(/\[\[(house|unsure|norules):\|/g, "[[$1|");
}

/** The rulebooks and house rules, as the model reads them */
export function rulesForModel({ books, houseRules }: GameRules) {
  return [
    ...books.map(
      ({ name, pages }, i) =>
        `<rulebook number="${i + 1}" name=${JSON.stringify(name)}>\n${pages
          .map(({ number, text }) => `<page id="p${i + 1}.${number}">\n${text}\n</page>`)
          .join("\n")}\n</rulebook>`
    ),
    ...(houseRules ? [`<house_rules>\n${houseRules}\n</house_rules>`] : []),
  ].join("\n\n");
}
