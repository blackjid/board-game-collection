/**
 * The rulebooks of the games: a PDF in the data folder, its text in the
 * database. A game can have several, as some come with a second book.
 */
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getDatabaseUrl } from "./database-url";
import { homeGamesWhere } from "./games";
import { HttpError, prismaCode } from "./http-error";
import { languageOf, MAX_LENGTH, readPdf } from "./pdf-text";
import prisma from "./prisma";
import type { Prisma } from "@prisma/client";
import { openLink, parseLink } from "./public-download";
import type { GameRules } from "./rule-marks";
import { MAX_PDF_MB, type GameRulebooks, type RulebookData, type RulebookGame } from "./rulebook-types";

const MAX_BYTES = MAX_PDF_MB * 1024 * 1024;
/** Of all books of a game: each question about it sends them (lib/ask-answer.ts) */
const MAX_BOOKS = 5;
const MIN_FREE_BYTES = 200 * 1024 * 1024;
const TIMEOUT_MS = 3 * 60_000;
const PART = ".part";

/** Beside the database, which is in the data folder */
function folder() {
  const data = process.env.DATA_PATH || path.dirname(getDatabaseUrl().replace(/^file:/, "").replace(/\?.*$/, ""));
  return path.resolve(/* turbopackIgnore: true */ data, "rulebooks");
}

const fileOf = (id: string) => path.join(/* turbopackIgnore: true */ folder(), `${id}.pdf`);

// ============================================================================
// Reading
// ============================================================================

const summary = { id: true, name: true, language: true, pageCount: true, sourceUrl: true } as const;
const oldestFirst = [{ createdAt: "asc" }, { id: "asc" }] as const;

function toData({ sourceUrl, ...book }: Omit<RulebookData, "source"> & { sourceUrl: string | null }): RulebookData {
  return { ...book, source: sourceUrl && new URL(sourceUrl).hostname.replace(/^www\./, "") };
}

const gameSelect = { id: true, name: true, selectedThumbnail: true, image: true, thumbnail: true } as const;
const cover = (game: { selectedThumbnail: string | null; image: string | null; thumbnail: string | null }) =>
  game.selectedThumbnail || game.image || game.thumbnail;

/** Null when there is no such game */
export async function getGameRulebooks(gameId: string): Promise<GameRulebooks | null> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { ...gameSelect, houseRules: true, rulebooks: { select: summary, orderBy: [...oldestFirst] } },
  });
  return (
    game && {
      game: { id: game.id, name: game.name, image: cover(game) },
      rulebooks: game.rulebooks.map(toData),
      houseRules: game.houseRules?.text ?? null,
    }
  );
}

/** All that rules questions about a game are answered from */
export async function getGameRules(gameId: string, db: Prisma.TransactionClient = prisma): Promise<GameRules> {
  const [books, house] = await Promise.all([
    db.rulebook.findMany({
      where: { gameId },
      select: { id: true, name: true, language: true, pages: { select: { number: true, text: true }, orderBy: { number: "asc" } } },
      orderBy: [...oldestFirst],
    }),
    db.houseRules.findUnique({ where: { gameId } }),
  ]);
  return { books, houseRules: house?.text ?? null };
}

/** The games of the home page, and any other with a rulebook, by name */
export async function getRulebookGames(): Promise<RulebookGame[]> {
  const home = await homeGamesWhere();
  const games = await prisma.game.findMany({
    where: { OR: [{ rulebooks: { some: {} } }, ...(home ? [{ collections: { some: home } }] : [])] },
    select: {
      ...gameSelect,
      houseRules: { select: { gameId: true } },
      rulebooks: { select: { language: true, pageCount: true }, orderBy: [...oldestFirst] },
    },
  });
  return games
    .map((game) => ({
      id: game.id,
      name: game.name,
      image: cover(game),
      rulebooks: game.rulebooks,
      hasHouseRules: !!game.houseRules,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The PDF, open for reading. A restored backup has the text of a book, not its file */
export async function openRulebook(id: string) {
  const { name } = await prisma.rulebook.findUniqueOrThrow({ where: { id }, select: { name: true } });
  try {
    const file = await open(fileOf(id), "r");
    return { name, size: (await file.stat()).size, stream: file.createReadStream() };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    throw new HttpError("The PDF is not on this server any more. Its text still is.", 404);
  }
}

// ============================================================================
// Adding
// ============================================================================

export type RulebookSource =
  | { file: ReadableStream<Uint8Array>; name: string }
  | { url: string };

/** "azul_rules-EN.pdf" is "Azul rules EN" */
function bookName(file: string) {
  const name = file
    .replace(/\.pdf$/i, "")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/[\s_+-]+/g, " ")
    .trim();
  return (name.charAt(0).toUpperCase() + name.slice(1, 120)).toWellFormed().trim() || "Rulebook";
}

function nameOfLink({ pathname }: URL) {
  const last = pathname.split("/").findLast(Boolean) ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * Save what comes in, at most MAX_BYTES, and only if it is a PDF. An upload that is
 * none is still read to its end: a browser hears the answer only when it has sent it all
 */
async function receive(source: Readable, file: string, signal: AbortSignal, fromLink: boolean): Promise<string> {
  const hash = createHash("sha256");
  let size = 0;
  let start = Buffer.alloc(0);
  let refused = false;
  const isPdf = () => start.subarray(0, 1024).includes("%PDF-");
  const notPdf = () =>
    new HttpError(
      fromLink ? "That link is a web page, not a PDF. Open it and copy the link of the PDF itself." : "This file is not a PDF.",
      422
    );
  const check = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > MAX_BYTES) return done(new HttpError(`This PDF is larger than ${MAX_PDF_MB} MB.`, 413));
      if (refused) return done();
      hash.update(chunk);
      if (start.length < 1024) {
        start = Buffer.concat([start, chunk]);
        refused = start.length >= 1024 && !isPdf();
        if (refused) return done(fromLink ? notPdf() : null);
      }
      done(null, chunk);
    },
    flush: (done) => done(isPdf() ? null : notPdf()),
  });
  await pipeline(source, check, createWriteStream(file, { flags: "wx", mode: 0o600 }), { signal });
  return hash.digest("hex");
}

/** What a crash left of a file on its way in. Never a PDF that was saved */
async function removeLeftovers(dir: string) {
  for (const name of await readdir(dir)) {
    if (!name.endsWith(PART)) continue;
    const file = path.join(/* turbopackIgnore: true */ dir, name);
    const { mtimeMs } = await stat(file).catch(() => ({ mtimeMs: Infinity }));
    if (mtimeMs < Date.now() - 24 * 60 * 60_000) await rm(file, { force: true });
  }
}

/** Read a PDF and keep it for a game. Throws an HttpError that says what is wrong with it */
export async function addRulebook(gameId: string, source: RulebookSource, signal: AbortSignal): Promise<RulebookData> {
  await prisma.game.findUniqueOrThrow({ where: { id: gameId }, select: { id: true } });
  const link = "url" in source ? parseLink(source.url) : null;

  const dir = folder();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await removeLeftovers(dir);
  const { bavail, bsize } = await statfs(dir);
  if (bavail * bsize < MIN_FREE_BYTES) throw new HttpError("The server is almost out of space.", 507);

  const id = randomUUID();
  const part = path.join(/* turbopackIgnore: true */ dir, `${id}${PART}`);
  const limit = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
  try {
    let hash: string;
    let name: string;
    if ("url" in source) {
      const { body, url } = await openLink(link!, limit);
      name = nameOfLink(url);
      hash = await receive(body, part, limit, true).catch((error) => {
        if (error instanceof HttpError) throw error;
        throw new HttpError("The download broke off. Try again.", 502);
      });
    } else {
      name = source.name;
      hash = await receive(Readable.fromWeb(source.file as Parameters<typeof Readable.fromWeb>[0]), part, limit, false).catch((error) => {
        if (limit.aborted && !signal.aborted) throw new HttpError("The upload took too long. Try again.", 408);
        throw error;
      });
    }

    const pages = await readPdf(part, signal);
    const length = pages.reduce((sum, page) => sum + page.length, 0);
    signal.throwIfAborted();
    // The file first: a row without its file would show a book that does not open
    await rename(part, fileOf(id));
    try {
      return await prisma.$transaction(async (tx) => {
        const book = await tx.rulebook.create({
          data: {
            id,
            gameId,
            name: bookName(name),
            language: languageOf(pages.join("\n")),
            pageCount: pages.length,
            length,
            hash,
            sourceUrl: link?.href ?? null,
            pages: { create: pages.map((text, i) => ({ number: i + 1, text })) },
          },
          select: summary,
        });
        const all = await tx.rulebook.aggregate({ where: { gameId }, _count: true, _sum: { length: true } });
        if (all._count > MAX_BOOKS) throw new HttpError(`A game can have ${MAX_BOOKS} rulebooks.`, 409);
        if ((all._sum.length ?? 0) > MAX_LENGTH) {
          throw new HttpError(
            all._count > 1 ? "Together, this game’s rulebooks would be too long." : "This rulebook is too long.",
            422
          );
        }
        return toData(book);
      });
    } catch (error) {
      await rm(fileOf(id), { force: true });
      if (prismaCode(error) === "P2002") throw new HttpError("This game already has this PDF.", 409);
      throw error;
    }
  } catch (error) {
    // Nobody waits for the answer, but it is no fault of the server
    if (signal.aborted) throw new HttpError("Adding the rulebook was broken off.", 400);
    throw error;
  } finally {
    await rm(part, { force: true });
  }
}

// ============================================================================
// Deleting, house rules
// ============================================================================

/** After the rows are gone. A file that stays behind harms nobody */
export async function removeRulebookFiles(ids: string[]) {
  for (const id of ids) {
    await rm(fileOf(id), { force: true }).catch((error) => console.error("[Rulebooks] A PDF could not be deleted:", error));
  }
}

export async function deleteRulebook(id: string) {
  await prisma.rulebook.delete({ where: { id } });
  await removeRulebookFiles([id]);
}

/** Empty text: none */
export async function saveHouseRules(gameId: string, value: string) {
  const text = value.trim();
  if (text) await prisma.houseRules.upsert({ where: { gameId }, create: { gameId, text }, update: { text } });
  else await prisma.houseRules.deleteMany({ where: { gameId } });
}
