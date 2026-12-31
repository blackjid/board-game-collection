/**
 * The text of a PDF. It is read by pdf-text.mjs in a process of its own: a PDF
 * comes from anywhere, so what reads it gets no secrets, may only read that file
 * and pdf.js, and is ended when it takes too long or too much memory. What goes through
 * its text more than once belongs there too, not in the server.
 */
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "./http-error";

export const MAX_PAGES = 300;
const TIMEOUT_MS = 60_000;
const MAX_HEAP_MB = 512;
/** All of the process: what pdf.js unpacks is outside the heap. A real rulebook takes about 250 */
const MAX_MEMORY_MB = 900;
/** Characters of one PDF */
export const MAX_LENGTH = 400_000;

// One at a time in the process, for the memory (see AGENTS.md on process-wide state)
const state = globalThis as unknown as { pdfReading?: Promise<unknown> };

type Result = { pages: string[]; readable: boolean } | { error: string; count?: number; detail?: string };

/** The memory of a process, null when it is gone */
async function memoryMb(pid: number): Promise<number | null> {
  if (process.platform === "linux") {
    const status = await readFile(`/proc/${pid}/status`, "utf8").catch(() => "");
    const kb = /^VmRSS:\s+(\d+)/m.exec(status)?.[1];
    return kb ? Number(kb) / 1024 : null;
  }
  return new Promise((resolve) =>
    execFile("ps", ["-o", "rss=", "-p", String(pid)], (error, out) => resolve(error ? null : Number(out) / 1024))
  );
}

function run(file: string, signal: AbortSignal): Promise<Result> {
  // Resolved at run time: the script is not part of the bundle
  const root = /* turbopackIgnore: true */ process.cwd();
  const script = path.join(/* turbopackIgnore: true */ root, "pdf-text.mjs");
  const args = [
    "--permission",
    `--allow-fs-read=${script}`,
    `--allow-fs-read=${path.join(/* turbopackIgnore: true */ root, "package.json")}`,
    `--allow-fs-read=${path.join(/* turbopackIgnore: true */ root, "node_modules")}/*`,
    `--allow-fs-read=${file}`,
    `--max-old-space-size=${MAX_HEAP_MB}`,
    script,
    file,
    String(MAX_PAGES),
    String(MAX_LENGTH),
  ];
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      args,
      { env: {} as NodeJS.ProcessEnv, timeout: TIMEOUT_MS, killSignal: "SIGKILL", maxBuffer: 8 * 1024 * 1024, signal },
      (error, stdout) => {
        clearInterval(watch);
        try {
          if (error) throw error;
          resolve(JSON.parse(stdout) as Result);
        } catch (failure) {
          reject(failure);
        }
      }
    );
    // From here: while pdf.js is busy, no timer of its own would run
    const watch = setInterval(async () => {
      const used = child.pid && child.exitCode === null ? await memoryMb(child.pid) : null;
      if (used && used > MAX_MEMORY_MB) child.kill("SIGKILL");
    }, 100);
    // Should memory run out all the same, Linux ends this one and not the server
    if (child.pid && process.platform === "linux") {
      writeFile(`/proc/${child.pid}/oom_score_adj`, "1000").catch(() => {});
    }
  });
}

/** The text of each page. Throws an HttpError that says why it cannot be read */
export async function readPdf(file: string, signal: AbortSignal): Promise<string[]> {
  const turn = (state.pdfReading ?? Promise.resolve()).then(() => {
    signal.throwIfAborted();
    return run(file, signal);
  });
  state.pdfReading = turn.catch(() => {});
  let result: Result;
  try {
    result = await turn;
  } catch (error) {
    signal.throwIfAborted();
    console.error("[Rulebooks] A PDF could not be read:", (error as Error).message.split("\n")[0]);
    throw new HttpError("This PDF can’t be read: it is too complex or broken. Try another one.", 422);
  }
  if ("error" in result) {
    if (result.error === "password") throw new HttpError("This PDF is locked with a password. Try another one.", 422);
    if (result.error === "pages") {
      throw new HttpError(`This PDF has ${result.count} pages. The most is ${MAX_PAGES}.`, 422);
    }
    if (result.error === "long") throw new HttpError("This rulebook is too long.", 422);
    console.error("[Rulebooks] A PDF could not be read:", result.detail);
    throw new HttpError("This PDF can’t be read: it is broken. Try another one.", 422);
  }

  if (!result.readable) {
    throw new HttpError("This PDF can’t be read: it has pictures of the pages, not their text. Try another one.", 422);
  }
  return result.pages;
}

const COMMON_WORDS: Record<string, string> = {
  en: "the and of to you is your with each this",
  es: "el los las del una que por con cada jugador",
  de: "der die das und ist ein eine nicht mit spieler",
  fr: "le les des et une vous dans est joueur votre",
  it: "il gli della che una per ogni giocatore sono del",
  pt: "os uma não você com cada jogador do da são",
  nl: "het een van de je speler elke niet zijn met",
};

/** The language most of the text is in, or null */
export function languageOf(text: string): string | null {
  const counts = new Map<string, number>();
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  const [best, second] = Object.entries(COMMON_WORDS)
    .map(([language, common]) => ({
      language,
      share: common.split(" ").reduce((sum, word) => sum + (counts.get(word) ?? 0), 0) / (words.length || 1),
    }))
    .sort((a, b) => b.share - a.share);
  return best.share > 0.05 && best.share > second.share * 1.3 ? best.language : null;
}
