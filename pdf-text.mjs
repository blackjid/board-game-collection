/**
 * Reads the text of one PDF, page by page, and prints it as JSON. Run by
 * lib/pdf-text.ts as a process of its own, without secrets and with few rights:
 * a PDF comes from anywhere, and reading one can take long or a lot of memory.
 *
 * node pdf-text.mjs <file> <most pages> <most characters>
 */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

// pdf.js wants these when it loads, only to draw, which never happens here
globalThis.DOMMatrix ??= class {};
globalThis.ImageData ??= class {};
globalThis.Path2D ??= class {};

const [file, maxPages, maxLength] = process.argv.slice(2);
const folder = path.dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));

// Control characters and those a font invented: nobody can read them
const NOISE = /[\p{Cc}\p{Co}\p{Cn}\uFFFD]/gu;

const clean = (text) =>
  text
    // Endless accents on one letter take normalize() very long
    .replace(/(\p{M}{8})\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(/[^\S\n]/g, " ")
    .replace(NOISE, (character) => (character === "\n" ? character : ""))
    // Last, so that nothing leaves a long row of spaces behind
    .replace(/ {2,}/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Whether this is text, or pictures with some stray characters */
function isReadable(raw, pages) {
  const letters = pages.join("").match(/\p{L}/gu)?.length ?? 0;
  const written = raw.join("").replace(/\s/g, "");
  const noise = written.match(NOISE)?.length ?? 0;
  return letters >= 40 * Math.min(pages.length, 10) && noise <= written.length * 0.2;
}

/** The lines of a page, with an empty one between paragraphs */
function toText(items) {
  let text = "";
  let last = null;
  for (const { str, transform, width, height, hasEOL } of items) {
    if (transform === undefined) continue;
    const [, , , , x, y] = transform;
    const size = height || Math.hypot(transform[2], transform[3]);
    if (str.trim()) {
      if (last) {
        const down = last.y - y;
        const line = Math.max(size, last.size);
        if (Math.abs(down) > line * 0.5) {
          // Further down than the next line, back up (another column), or other letters
          const next = down > 0 && down < line * 1.75 && Math.abs(size - last.size) < line * 0.2;
          text = `${text.trimEnd()}${next ? "\n" : "\n\n"}`;
        } else if (x - last.end > size * 0.15 && !/\s$/.test(text) && !/^\s/.test(str)) {
          text += " ";
        }
      }
      last = { y, size, end: x + width };
    }
    text += str;
    if (hasEOL && !text.endsWith("\n")) text += "\n";
  }
  return text;
}

async function read() {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await getDocument({
    data: new Uint8Array(await readFile(file)),
    cMapUrl: `${folder}/cmaps/`,
    standardFontDataUrl: `${folder}/standard_fonts/`,
    wasmUrl: `${folder}/wasm/`,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;
  if (document.numPages > Number(maxPages)) return { error: "pages", count: document.numPages };
  const raw = [];
  let length = 0;
  for (let number = 1; number <= document.numPages; number++) {
    const page = await document.getPage(number);
    const text = toText((await page.getTextContent()).items);
    page.cleanup();
    raw.push(text);
    length += text.length;
    // Spaces and noise go later
    if (length > Number(maxLength) * 2) return { error: "long" };
  }
  const pages = raw.map(clean);
  if (pages.reduce((sum, page) => sum + page.length, 0) > Number(maxLength)) return { error: "long" };
  return { pages, readable: isReadable(raw, pages) };
}

let result;
try {
  result = await read();
} catch (error) {
  result = { error: error?.name === "PasswordException" ? "password" : "broken", detail: `${error?.name}: ${error?.message}`.slice(0, 200) };
}
process.stdout.write(JSON.stringify(result), () => process.exit(0));
