// @vitest-environment node
import { ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createDeflate, deflateSync } from "node:zlib";
import { afterAll, describe, expect, it, vi } from "vitest";
import { languageOf, MAX_LENGTH, readPdf } from "./pdf-text";

const dir = mkdtempSync(path.join(tmpdir(), "pdf-text-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
vi.spyOn(console, "error").mockImplementation(() => {});

/** One page with this content; the font reads as `unicode` says */
function pdf(content: Buffer | string, { filter = "", unicode = "" } = {}) {
  const file = path.join(dir, `${Math.random()}.pdf`);
  const stream = (dict: string, data: Buffer | string) => [`<<${dict}/Length ${data.length}>> stream\n`, data, "\nendstream endobj\n"];
  const parts = [
    "%PDF-1.4\n1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj\n2 0 obj <</Type/Pages/Kids[3 0 R]/Count 1>> endobj\n",
    "3 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 900 300]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>> endobj\n4 0 obj ",
    ...stream(filter, content),
    `5 0 obj <</Type/Font/Subtype/Type1/BaseFont/Helvetica${unicode && "/ToUnicode 6 0 R"}>> endobj\n6 0 obj `,
    ...stream("", unicode),
    "trailer <</Root 1 0 R>>",
  ];
  writeFileSync(file, Buffer.concat(parts.map((part) => Buffer.from(part as string))));
  return file;
}
const show = (text: string, size = 12) => `BT /F ${size} Tf 20 200 Td (${text}) Tj ET`;
const read = (file: string, signal = new AbortController().signal) => readPdf(file, signal);
const WORDS = "Shuffle the deck and deal five cards to each player at the table.";

/** Every "A" is this */
const unicode = (hex: string) =>
  `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def /CMapType 2 def
1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfchar <41> <${hex}> <20> <0020> endbfchar endcmap end end`;

describe("readPdf", () => {
  it("reads the text", async () => {
    expect(await read(pdf(show(WORDS)))).toEqual([WORDS]);
  });

  it("does not hold up the server with a text made to be slow", async () => {
    let longest = 0;
    let last = performance.now();
    const watch = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }, 10);
    const pack = (text: string) => ({ content: deflateSync(text), filter: "/Filter/FlateDecode" });
    for (const [text, hex] of [[" A".repeat(150_000), "E000"], ["A".repeat(150_000), "03010316"]]) {
      const { content, filter } = pack(show(text, 0.001));
      await expect(read(pdf(content, { filter, unicode: unicode(hex) }))).rejects.toMatchObject({ status: 422 });
    }
    clearInterval(watch);
    expect(longest).toBeLessThan(1500);
  }, 30_000);

  it("refuses more text than a rulebook has", async () => {
    // One line below another: what is off the page is not read
    const lines = `(${WORDS}) Tj 0 -0.01 Td `.repeat(Math.ceil((MAX_LENGTH * 1.2) / WORDS.length));
    await expect(read(pdf(`BT /F 1 Tf 20 290 Td ${lines} ET`))).rejects.toThrow("too long");
  }, 30_000);

  it("ends a PDF that unpacks to more memory than allowed", async () => {
    // 1.5 GB of spaces, packed twice into a few kilobytes
    const packer = createDeflate({ level: 9 });
    const once: Buffer[] = [];
    packer.on("data", (chunk: Buffer) => once.push(chunk));
    const block = Buffer.alloc(16 * 1024 * 1024, " ");
    for (let i = 0; i < 96; i++) await new Promise((resolve) => packer.write(block, resolve));
    await new Promise<void>((resolve) => packer.on("end", resolve).end());
    const file = pdf(deflateSync(Buffer.concat(once), { level: 9 }), { filter: "/Filter[/FlateDecode/FlateDecode]" });

    const kill = vi.spyOn(ChildProcess.prototype, "kill");
    await expect(read(file)).rejects.toThrow("too complex");
    expect(kill).toHaveBeenCalledWith("SIGKILL");
  }, 60_000);

  it("skips one whose reader is gone", async () => {
    const gone = new AbortController();
    gone.abort();
    await expect(read(pdf(show(WORDS)), gone.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(await read(pdf(show(WORDS)))).toEqual([WORDS]);
  });
});

describe("languageOf", () => {
  it.each([
    ["en", "Each player takes one of the cards and gives it to the player on the left."],
    ["es", "Cada jugador toma una de las cartas y la entrega con el resto del mazo."],
    ["de", "Der Spieler nimmt eine Karte und legt sie auf den Tisch, die Karte ist nicht verdeckt."],
    [null, "Lorem 12 34 56"],
  ])("tells %s", (language, text) => expect(languageOf(text)).toBe(language));
});
