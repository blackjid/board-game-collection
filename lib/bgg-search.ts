import { getBggClient, type BggGameDetails, type BggSearchHit } from "./bgg";
import { BggError } from "./bgg/errors";
import { TtlCache } from "./ttl-cache";
import { normalizeForSearch } from "./utils";

export interface FoundGame extends BggSearchHit {
  thumbnail: string | null;
  designers: string[];
}

/** Where the next page of a search starts */
export interface MoreResults {
  q: string;
  designer?: string;
  offset: number;
}

export interface BggSearchPage {
  games: FoundGame[];
  more: MoreResults | null;
}

/** One page: as many games as one BGG details request takes */
const PAGE = 20;
/** Games looked at for a designer in one go; "more" goes on from there */
const DESIGNER_SCAN = 100;
const BUDGET_MS = 20_000;
const DETAILS_MS = 5_000;
const TTL_MS = 5 * 60 * 1000;

// What BGG answered, so repeating a search does not spend its quota again
const hitsCache = new TtlCache<BggSearchHit[]>(TTL_MS, 30);
const pageCache = new TtlCache<BggSearchPage>(TTL_MS, 100);

export function clearBggSearchCache() {
  hitsCache.clear();
  pageCache.clear();
}

/** Only letters and digits count, without accents: "Catan: Junior!" is "catan junior" */
const plain = (text: string) => normalizeForSearch(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** How well a name answers the query, 0 best. BGG itself only sorts by the alphabet */
function rank(name: string, query: string): number {
  const text = plain(name);
  if (text === query) return 0;
  if (text.startsWith(`${query} `)) return 1;
  return ` ${text} `.includes(` ${query} `) ? 2 : 3;
}

/** Every game BGG finds for a name, the best matches first */
async function findByName(name: string, deadline: number): Promise<BggSearchHit[]> {
  const query = plain(name);
  const cached = hitsCache.get(query);
  if (cached) return cached;

  const hits = await getBggClient().search(name, deadline - Date.now());
  const sorted = hits
    .map((hit) => ({ hit, by: rank(hit.name, query) * 2 + Number(hit.isExpansion) }))
    .sort((a, b) => a.by - b.by)
    .map(({ hit }) => hit);
  // An empty answer is often a passing BGG problem: ask again
  if (sorted.length > 0) hitsCache.set(query, sorted);
  return sorted;
}

const withDetails = (hit: BggSearchHit, details?: BggGameDetails): FoundGame => ({
  ...hit,
  thumbnail: details?.thumbnail ?? null,
  designers: details?.designers ?? [],
});

const loadDetails = async (hits: BggSearchHit[], timeoutMs: number) => {
  const details = await getBggClient().getGamesDetails(hits.map((h) => h.id), { timeoutMs, urgent: true });
  return new Map(details.map((d) => [d.id, d]));
};

async function pageByName(q: string, offset: number, deadline: number): Promise<BggSearchPage> {
  const hits = await findByName(q, deadline);
  const batch = hits.slice(offset, offset + PAGE);
  if (offset > 0) assertStillFound(hits);
  if (batch.length === 0) return { games: [], more: null };

  // Only pictures, designers and the order within the page: the names stay if this fails
  const details = await loadDetails(batch, Math.min(DETAILS_MS, deadline - Date.now())).catch((error) => {
    console.log("[Search] Details unavailable:", error);
    return null;
  });
  const query = plain(q);
  const votes = (hit: BggSearchHit) => details?.get(hit.id)?.numRatings ?? 0;
  const games = batch
    // Several games share a generic name: the best known first
    .sort((a, b) => rank(a.name, query) - rank(b.name, query) || votes(b) - votes(a))
    .map((hit) => withDetails(hit, details?.get(hit.id)));
  const next = offset + PAGE;
  const page = { games, more: next < hits.length ? { q, offset: next } : null };
  if (details) pageCache.set(cacheKey(q, "", offset), page);
  return page;
}

/** A later page follows games already shown: nothing at all is BGG failing, not the end */
function assertStillFound(hits: BggSearchHit[]) {
  if (hits.length === 0) throw new BggError("BGG_UPSTREAM", "BoardGameGeek answered without results");
}

async function pageByDesigner(
  { q, designer, offset }: Required<MoreResults>,
  deadline: number,
  signal?: AbortSignal
): Promise<BggSearchPage> {
  const hits = await findByName(q, deadline);
  if (offset > 0) assertStillFound(hits);
  const words = plain(designer).split(" ");
  const isBy = (names: string[]) =>
    names.some((name) => {
      const parts = plain(name).split(" ");
      return words.every((word) => parts.some((part) => part.startsWith(word)));
    });

  const games: FoundGame[] = [];
  let next = offset;
  while (next < hits.length && next < offset + DESIGNER_SCAN && games.length < PAGE) {
    signal?.throwIfAborted();
    const batch = hits.slice(next, next + PAGE);
    let details;
    try {
      details = await loadDetails(batch, deadline - Date.now());
    } catch (error) {
      // Keep what was looked at: "more" goes on from here
      if (next > offset) break;
      throw error;
    }
    for (const hit of batch) {
      const found = details.get(hit.id);
      if (found && isBy(found.designers)) games.push(withDetails(hit, found));
    }
    next += PAGE;
  }
  const page = { games, more: next < hits.length ? { q, designer, offset: next } : null };
  if (hits.length > 0) pageCache.set(cacheKey(q, designer, offset), page);
  return page;
}

const cacheKey = (q: string, designer: string, offset: number) =>
  JSON.stringify([plain(q), plain(designer), offset]);

/** "age of war knizia" as a name and a designer: the designer's one or two words last, or first */
function splitDesigner(query: string): { q: string; designer: string }[] {
  const words = query.trim().split(/\s+/);
  const cuts = [-1, -2, 1, 2].filter((cut) => Math.abs(cut) < words.length);
  return cuts
    .map((cut) =>
      cut < 0
        ? { q: words.slice(0, cut).join(" "), designer: words.slice(cut).join(" ") }
        : { q: words.slice(cut).join(" "), designer: words.slice(0, cut).join(" ") }
    )
    .filter(({ q, designer }) => plain(q).length >= 2 && plain(designer).length >= 2);
}

/**
 * One page of the BGG games for a query: a name, or a name and its designer.
 * BGG only searches names, so the designer is looked for in the games it finds.
 */
export async function searchBggGames({
  q,
  designer = "",
  offset = 0,
  signal,
}: {
  q: string;
  designer?: string;
  offset?: number;
  /** Stops asking BGG once nobody waits for the answer */
  signal?: AbortSignal;
}): Promise<BggSearchPage> {
  const cached = pageCache.get(cacheKey(q, designer, offset));
  if (cached) return cached;

  const deadline = Date.now() + BUDGET_MS;
  if (designer) return pageByDesigner({ q, designer, offset }, deadline, signal);

  const page = await pageByName(q, offset, deadline);
  if (page.games.length > 0 || offset > 0) return page;

  // No such name: the designer may be in it
  for (const split of splitDesigner(q)) {
    signal?.throwIfAborted();
    // A failure is passed on: "nothing found" would be wrong
    const found = await pageByDesigner({ ...split, offset: 0 }, deadline, signal);
    if (found.games.length > 0) {
      pageCache.set(cacheKey(q, "", 0), found);
      return found;
    }
    // A guess with this many games is as far as one search goes
    if (found.more) return found;
  }
  return page;
}
