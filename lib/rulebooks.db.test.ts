// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync, utimesSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.unmock("@/lib/prisma");
vi.mock("./public-download", async (original) => ({ ...(await original<object>()), openLink: vi.fn() }));

const dir = mkdtempSync(path.join(tmpdir(), "rulebooks-"));
let db: TestDb;
let books: typeof import("./rulebooks");
let deleteGame: typeof import("./delete-game").deleteGame;
let openLink: ReturnType<typeof vi.fn>;

/** The smallest PDF: a line of text for each page */
function pdf(...pages: string[]) {
  const objects = pages.flatMap((text, i) => {
    const stream = `BT /F 12 Tf 20 200 Td (${text}) Tj ET`;
    return [
      `${10 + i * 2} 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 900 300]/Contents ${11 + i * 2} 0 R/Resources<</Font<</F 5 0 R>>>>>> endobj`,
      `${11 + i * 2} 0 obj <</Length ${stream.length}>> stream\n${stream}\nendstream endobj`,
    ];
  });
  return [
    "%PDF-1.4",
    "1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj",
    `2 0 obj <</Type/Pages/Kids[${pages.map((_, i) => `${10 + i * 2} 0 R`).join(" ")}]/Count ${pages.length}>> endobj`,
    "5 0 obj <</Type/Font/Subtype/Type1/BaseFont/Helvetica>> endobj",
    ...objects,
    "trailer <</Root 1 0 R>>",
  ].join("\n");
}
const RULES = "The players and the dealer: shuffle the deck, then deal five cards to each player.";
const SECOND = "On your turn you take one of the cards and give it to the player at your left.";

const add = (content: string, name = "glass_orchard-rules.pdf", gameId = "1") =>
  books.addRulebook(gameId, { file: new Blob([content]).stream(), name }, new AbortController().signal);
const files = () => (existsSync(path.join(dir, "rulebooks")) ? readdirSync(path.join(dir, "rulebooks")) : []);

beforeAll(async () => {
  db = await createTestDb();
  vi.stubEnv("DATA_PATH", dir);
  books = await import("./rulebooks");
  ({ deleteGame } = await import("./delete-game"));
  openLink = vi.mocked((await import("./public-download")).openLink) as never;
});
afterAll(async () => {
  await db.cleanup();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  await db.prisma.game.deleteMany();
  rmSync(path.join(dir, "rulebooks"), { recursive: true, force: true });
  await db.prisma.game.createMany({ data: [{ id: "1", name: "Glass Orchard" }, { id: "2", name: "Signal Peak" }] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("addRulebook", () => {
  it("keeps the file and the text of each page", async () => {
    const book = await add(pdf(RULES, SECOND));
    expect(book).toEqual({ id: book.id, name: "Glass orchard rules", language: "en", pageCount: 2, source: null });
    expect(files()).toEqual([`${book.id}.pdf`]);
    expect(await db.prisma.rulebookPage.findMany({ orderBy: { number: "asc" } })).toEqual([
      { rulebookId: book.id, number: 1, text: RULES },
      { rulebookId: book.id, number: 2, text: SECOND },
    ]);
    const { name, size, stream } = await books.openRulebook(book.id);
    stream.destroy();
    expect([name, size]).toEqual(["Glass orchard rules", pdf(RULES, SECOND).length]);
  });

  it.each([
    ["what is no PDF", "<html>", /not a PDF/, 422],
    ["a broken PDF", "%PDF-1.4 and nothing else", /can’t be read/, 422],
    ["pictures without text", pdf(""), /pictures of the pages/, 422],
    ["too many pages", pdf(...Array(301).fill("x")), /301 pages/, 422],
    ["one too large", `%PDF-${"x".repeat(31 * 1024 * 1024)}`, /larger than 30 MB/, 413],
  ])("refuses %s and leaves nothing behind", async (_, content, message, status) => {
    await expect(add(content)).rejects.toMatchObject({ message: expect.stringMatching(message), status });
    expect(files()).toEqual([]);
    expect(await db.prisma.rulebook.count()).toBe(0);
  });

  it("hears out an upload that is no PDF, so that its browser gets the answer", async () => {
    let sent = 0;
    const file = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(64 * 1024));
        if (++sent === 100) controller.close();
      },
    });
    await expect(books.addRulebook("1", { file, name: "x" }, new AbortController().signal)).rejects.toThrow("not a PDF");
    expect(sent).toBe(100);
  });

  it("takes the same PDF once for each game", async () => {
    const book = await add(pdf(RULES));
    await expect(add(pdf(RULES))).rejects.toMatchObject({ status: 409 });
    expect(files()).toEqual([`${book.id}.pdf`]);
    await add(pdf(RULES), "x.pdf", "2");
    expect(files()).toHaveLength(2);
    await expect(add(pdf(RULES), "x.pdf", "nope")).rejects.toMatchObject({ code: "P2025" });
  });

  it("downloads a link, and says when it is a web page", async () => {
    const answer = (content: string) => {
      const body = new PassThrough();
      body.end(content);
      openLink.mockResolvedValueOnce({ body, url: new URL("https://www.files.example/a/Signal%20Peak.pdf") });
    };
    const link = (url: string) => books.addRulebook("2", { url }, new AbortController().signal);
    answer(pdf(RULES));
    expect(await link("https://www.files.example/get?id=5")).toMatchObject({ name: "Signal Peak", source: "files.example" });
    answer("<html>");
    await expect(link("https://files.example/")).rejects.toMatchObject({ message: expect.stringMatching(/web page/) });
    await expect(link("http://files.example/")).rejects.toMatchObject({ status: 400 });
    expect(files()).toHaveLength(1);
  });

  it("clears what a crash left, never a saved PDF", async () => {
    const folder = path.join(dir, "rulebooks");
    mkdirSync(folder);
    for (const name of ["old.part", "new.part", "old.pdf"]) writeFileSync(path.join(folder, name), "x");
    for (const name of ["old.part", "old.pdf"]) utimesSync(path.join(folder, name), 1, 1);
    const book = await add(pdf(RULES));
    expect(files().sort()).toEqual([`${book.id}.pdf`, "new.part", "old.pdf"].sort());
  });
});

describe("a game's rulebooks", () => {
  it("lists the games of the home page and those with a book", async () => {
    const primary = await db.prisma.collection.findFirstOrThrow({ where: { isPrimary: true } });
    await db.prisma.collectionGame.create({ data: { collectionId: primary.id, gameId: "2" } });
    expect((await books.getRulebookGames()).map(({ name }) => name)).toEqual(["Signal Peak"]);
    await add(pdf(RULES));
    await books.saveHouseRules("2", "  We share ties. ");
    expect(await books.getRulebookGames()).toEqual([
      { id: "1", name: "Glass Orchard", image: null, rulebooks: [{ language: "en", pageCount: 1 }], hasHouseRules: false },
      { id: "2", name: "Signal Peak", image: null, rulebooks: [], hasHouseRules: true },
    ]);
    expect((await books.getGameRulebooks("2"))?.houseRules).toBe("We share ties.");
    await books.saveHouseRules("2", " ");
    expect((await books.getGameRulebooks("2"))?.houseRules).toBeNull();
    expect(await books.getGameRulebooks("3")).toBeNull();
  });

  it("says so when only the text was restored", async () => {
    const { id } = await add(pdf(RULES));
    rmSync(path.join(dir, "rulebooks", `${id}.pdf`));
    await expect(books.openRulebook(id)).rejects.toMatchObject({ status: 404 });
    await books.deleteRulebook(id);
    expect(await db.prisma.rulebookPage.count()).toBe(0);
  });

  it("goes with the game, its files too", async () => {
    await add(pdf(RULES));
    await books.saveHouseRules("1", "Ties are shared");
    await deleteGame("1", { id: "u", role: "admin" }, 0);
    expect(files()).toEqual([]);
    expect([await db.prisma.rulebookPage.count(), await db.prisma.houseRules.count()]).toEqual([0, 0]);
  });
});
