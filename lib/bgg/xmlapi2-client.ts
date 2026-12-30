import { XMLParser, XMLValidator } from "fast-xml-parser";
import { decode } from "html-entities";
import { BggError } from "./errors";
import { RequestQueue } from "./request-queue";
import { parseScore } from "../play-result";
import type { PlayerCountPoll } from "../player-count";
import type {
  BggClient,
  GameDetailsOptions,
  BggGameDetails,
  BggCollection,
  BggCollectionItem,
  BggPlay,
  BggPlayLog,
  BggSearchHit,
  BggHotItem,
} from "./types";

// ============================================================================
// XML API v2 Configuration
// ============================================================================

const BGG_API_BASE = "https://boardgamegeek.com/xmlapi2";
const DEFAULT_RATE_LIMIT_MS = 500; // 2 requests per second (500ms delay between requests)
const MAX_THINGS_PER_REQUEST = 20; // BGG limits to 20 items per thing request
const PLAYS_PER_PAGE = 100;
const MAX_PLAYS_PER_ENTRY = 100;
const MAX_RETRIES = 4; // 429, 5xx and network errors
const MAX_QUEUED_RETRIES = 8; // 202: BGG queues collection exports (~1 minute total)
const RETRY_DELAY_MS = 2000;
const MAX_QUEUED_DELAY_MS = 15_000;
const MAX_RETRY_AFTER_MS = 60_000; // longer than this: give up and report it
// Total time per call, waits and retries included
const CALL_BUDGET_MS = 60_000;
const SEARCH_BUDGET_MS = 10_000; // someone is watching the spinner
const REQUEST_TIMEOUT_MS = 30_000; // one attempt; 20 games with versions is large

// ============================================================================
// XML Parser Configuration
// ============================================================================

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  // Keep every value a string: titles like "1846" are not numbers
  parseTagValue: false,
  parseAttributeValue: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  isArray: (tagName) => {
    // These elements can appear multiple times
    return ["item", "link", "name", "poll", "result", "results"].includes(tagName);
  },
});

// ============================================================================
// Helper Functions
// ============================================================================

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Strip HTML tags from text
 */
function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Decode HTML entities in text using the 'he' library
 * Handles all HTML entities (named, decimal, and hex numeric)
 * Exported for use in other modules (e.g., fixing existing database records)
 */
export function decodeHtmlEntities(text: string): string {
  if (!text) return text;
  return decode(text);
}

/**
 * Parse a number from BGG, which uses 0 for "unknown"
 */
function knownNumber(value: string | undefined): number | null {
  const number = Number(value);
  return Number.isFinite(number) && number !== 0 ? number : null;
}

/** Same, rounded to one decimal */
function knownDecimal(value: string | undefined): number | null {
  const number = knownNumber(value);
  return number === null ? null : Math.round(number * 10) / 10;
}

/**
 * Log rate limit headers from response for debugging
 */
function logRateLimitInfo(response: Response, context: string): void {
  const headers = {
    limit: response.headers.get("X-RateLimit-Limit"),
    remaining: response.headers.get("X-RateLimit-Remaining"),
    reset: response.headers.get("X-RateLimit-Reset"),
    retryAfter: response.headers.get("Retry-After"),
  };
  // Only log if any rate limit headers are present
  if (Object.values(headers).some(Boolean)) {
    console.log(`[XmlApi2Client] Rate limit info for ${context}:`, headers);
  }
}

/**
 * Parse Retry-After header value
 * Can be either seconds (integer) or HTTP-date
 * Returns delay in milliseconds, or null when absent or unreadable
 */
function parseRetryAfter(retryAfter: string | null): number | null {
  if (!retryAfter) {
    return null;
  }

  // Try parsing as seconds (most common)
  if (/^\d+$/.test(retryAfter.trim())) {
    return parseInt(retryAfter, 10) * 1000;
  }

  // Try parsing as HTTP-date
  const date = new Date(retryAfter);
  if (!isNaN(date.getTime())) {
    return Math.max(date.getTime() - Date.now(), 1000); // At least 1 second
  }

  return null;
}

interface PlayEntry {
  "@_id": string;
  "@_date"?: string;
  "@_quantity"?: string;
  "@_length"?: string;
  "@_incomplete"?: string;
  "@_location"?: string;
  item?: { "@_objectid"?: string; "@_name"?: string; subtypes?: { subtype?: Subtype | Subtype[] } | "" }[];
  comments?: string;
  players?: { player?: PlayEntryPlayer | PlayEntryPlayer[] } | "";
}
type Subtype = { "@_value"?: string };
type PlayEntryPlayer = { "@_name"?: string; "@_username"?: string; "@_score"?: string; "@_win"?: string };

/** What other apps sign the plays they send to BGG with */
const APP_TAGS = /#(BGGCatalog|bgstats)\b/gi;

function parsePlay(entry: PlayEntry): BggPlay | null {
  const item = entry.item?.[0];
  const gameId = item?.["@_objectid"];
  if (!entry["@_id"] || !gameId) return null;
  const text = (value: string | undefined, max: number) =>
    decodeHtmlEntities(value ?? "").trim().slice(0, max);

  const date = entry["@_date"] ?? "";
  const subtypes = [(item.subtypes || undefined)?.subtype ?? []].flat();
  return {
    id: entry["@_id"],
    // "0000-00-00" when it has none
    date: /^[1-9]\d{3}-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : null,
    quantity: Math.min(Math.max(Math.trunc(Number(entry["@_quantity"])) || 1, 1), MAX_PLAYS_PER_ENTRY),
    minutes: knownNumber(entry["@_length"]),
    incomplete: entry["@_incomplete"] === "1",
    location: text(entry["@_location"], 200) || null,
    comments: text(entry.comments, 5000).replace(APP_TAGS, "").trim() || null,
    game: {
      id: gameId,
      name: text(item["@_name"], 300) || `Game ${gameId}`,
      isExpansion: subtypes.some((subtype) => subtype["@_value"] === "boardgameexpansion"),
    },
    players: [(entry.players || undefined)?.player ?? []].flat().flatMap((player) => {
      const name = text(player["@_name"], 100) || text(player["@_username"], 100);
      // Scores are free text there, some apps send "null"
      const score = parseScore(player["@_score"] ?? "");
      return name
        ? [{ name, score: Number.isNaN(score) ? null : score, isWinner: player["@_win"] === "1" }]
        : [];
    }),
  };
}

/** The suggested_numplayers poll; null when nobody has voted */
function parsePlayerCountPoll(polls: Poll[] | undefined): PlayerCountPoll | null {
  const poll = polls?.find((p) => p["@_name"] === "suggested_numplayers");
  const rows = (poll?.results ?? []).flatMap((row): PlayerCountPoll => {
    const votes = (value: string) =>
      Number(row.result?.find((r) => r["@_value"] === value)?.["@_numvotes"]) || 0;
    const counts = [votes("Best"), votes("Recommended"), votes("Not Recommended")] as const;
    const players = row["@_numplayers"];
    return players && counts.some(Boolean) ? [[players, ...counts]] : [];
  });
  return rows.length > 0 ? rows : null;
}

// ============================================================================
// XmlApi2Client - Uses BGG's official XML API v2
// ============================================================================

/**
 * BGG Client implementation using the official XML API v2
 * Requires a registered application token
 *
 * @see https://boardgamegeek.com/wiki/page/BGG_XML_API2
 */
export class XmlApi2Client implements BggClient {
  readonly clientType = "xmlapi2" as const;

  private readonly token: string;
  private readonly queue: RequestQueue;

  constructor(token: string, rateLimitMs: number = DEFAULT_RATE_LIMIT_MS) {
    this.token = token;
    this.queue = new RequestQueue(rateLimitMs);
  }

  /**
   * One authenticated request, in turn. The body is read while holding the turn,
   * and a request that hangs is cut off.
   */
  private send(url: string, deadline: number, urgent: boolean) {
    return this.queue.run(
      async () => {
        const abort = new AbortController();
        const timer = setTimeout(
          () => abort.abort(new Error("timed out")),
          Math.max(Math.min(deadline - Date.now(), REQUEST_TIMEOUT_MS), 0)
        );
        try {
          const response = await fetch(url, {
            headers: {
              Authorization: `Bearer ${this.token}`,
              Accept: "application/xml",
            },
            signal: abort.signal,
          });
          // Log rate limit headers for debugging (if present)
          logRateLimitInfo(response, url);
          const body = response.status === 200 ? await response.text() : "";
          return { response, body };
        } catch (error) {
          throw abort.signal.aborted ? abort.signal.reason : error;
        } finally {
          clearTimeout(timer);
        }
      },
      { urgent, deadline }
    );
  }

  /**
   * Fetch with retry logic for 202 (queued), 429 (rate limit), 5xx and network
   * errors. Returns the body of a 200 response, otherwise throws a BggError.
   */
  private async fetchWithRetry(url: string, deadline: number, urgent: boolean): Promise<string> {
    let queued = 0;
    let failures = 0;

    for (;;) {
      let response: Response;
      try {
        const answer = await this.send(url, deadline, urgent);
        response = answer.response;
        if (response.status === 200) return answer.body;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        const delay = RETRY_DELAY_MS * Math.pow(2, failures);
        if (++failures >= MAX_RETRIES || Date.now() + delay >= deadline) {
          throw new BggError("BGG_UPSTREAM", `Could not reach BoardGameGeek: ${reason}`);
        }
        await sleep(delay);
        continue;
      }

      const { status } = response;

      if (status === 401 || status === 403) {
        throw new BggError(
          "BGG_AUTH",
          `BoardGameGeek rejected the API token (HTTP ${status}). Check BGG_TOKEN.`
        );
      }

      if (status !== 202 && status !== 429 && status < 500) {
        const message = `BoardGameGeek request failed (HTTP ${status})`;
        throw new BggError("BGG_UPSTREAM", message, undefined, true);
      }

      const retryAfter = parseRetryAfter(response.headers.get("Retry-After"));
      const attempt = status === 202 ? ++queued : ++failures;
      const exhausted = attempt >= (status === 202 ? MAX_QUEUED_RETRIES : MAX_RETRIES);

      const fallback =
        status === 202
          ? Math.min(RETRY_DELAY_MS * Math.pow(1.5, attempt - 1), MAX_QUEUED_DELAY_MS)
          : RETRY_DELAY_MS * Math.pow(2, attempt - 1); // 2s, 4s, 8s
      const delay = Math.round(retryAfter ?? fallback);
      if (
        exhausted ||
        (retryAfter ?? 0) > MAX_RETRY_AFTER_MS ||
        Date.now() + delay >= deadline
      ) {
        const wait = retryAfter ?? undefined;
        if (status === 202) {
          throw new BggError(
            "BGG_QUEUED",
            "BoardGameGeek is still preparing the data. Try again in a few minutes.",
            wait
          );
        }
        if (status === 429) {
          throw new BggError(
            "BGG_RATE_LIMITED",
            "BoardGameGeek is rate limiting requests. Try again later.",
            wait
          );
        }
        throw new BggError("BGG_UPSTREAM", `BoardGameGeek is unavailable (HTTP ${status})`, wait);
      }

      console.log(`[XmlApi2Client] HTTP ${status}, attempt ${attempt}, retrying in ${delay}ms...`);
      await sleep(delay);
    }
  }

  /**
   * Fetch a URL and return the <item> elements of its <items> root.
   * An empty array means BGG really answered with an empty list.
   */
  private async fetchItems<T>(url: string, deadline?: number, urgent?: boolean): Promise<T[]> {
    return (await this.fetchList<T>(url, deadline, urgent)).items;
  }

  /** Fetch a URL and return its parsed XML document, or throw what BGG says is wrong */
  private async fetchXml<T>(url: string, deadline: number, urgent: boolean): Promise<T> {
    const xmlString = await this.fetchWithRetry(url, deadline, urgent);

    let data: T & {
      errors?: { error?: { message?: unknown } | { message?: unknown }[] };
      div?: unknown;
    };
    try {
      // The parser accepts truncated documents, so validate first
      if (XMLValidator.validate(xmlString) !== true) {
        throw new Error("invalid XML");
      }
      data = xmlParser.parse(xmlString);
    } catch (error) {
      console.error("[XmlApi2Client] XML parsing error:", error);
      const message = "BoardGameGeek returned an unreadable response";
      throw new BggError("BGG_UPSTREAM", message, undefined, true);
    }

    // The play log says it in a <div>, with status 200
    if (data.errors || data.div) {
      const first = data.errors ? [data.errors.error].flat()[0]?.message : JSON.stringify(data.div);
      const message = String(first ?? "unknown error");
      if (/invalid (username|object or user)/i.test(message)) {
        throw new BggError("BGG_INVALID_USER", "BoardGameGeek does not know that username");
      }
      throw new BggError("BGG_UPSTREAM", `BoardGameGeek error: ${message}`, undefined, true);
    }
    return data;
  }

  /** As fetchItems, with whether BGG sent as many items as it said */
  private async fetchList<T>(
    url: string,
    deadline = Date.now() + CALL_BUDGET_MS,
    urgent = false
  ): Promise<{ items: T[]; complete: boolean }> {
    const data = await this.fetchXml<{ items?: { item?: T[] | T; "@_totalitems"?: string } }>(
      url,
      deadline,
      urgent
    );

    // An empty <items></items> parses to "", so test for the key, not the value
    if (data.items === undefined) {
      const message = "BoardGameGeek returned an unexpected response";
      throw new BggError("BGG_UPSTREAM", message, undefined, true);
    }

    const item = data.items.item;
    if (!item) {
      if (Number(data.items["@_totalitems"]) > 0) {
        const message = "BoardGameGeek returned an incomplete list";
        throw new BggError("BGG_UPSTREAM", message, undefined, true);
      }
      return { items: [], complete: true };
    }
    const items = Array.isArray(item) ? item : [item];
    return { items, complete: !(items.length < Number(data.items["@_totalitems"])) };
  }

  /**
   * Get detailed information about a single game
   */
  async getGameDetails(gameId: string): Promise<BggGameDetails | null> {
    const results = await this.getGamesDetails([gameId]);
    return results.length > 0 ? results[0] : null;
  }

  /**
   * Get detailed information about multiple games
   * Automatically batches requests to respect the 20 item limit
   */
  async getGamesDetails(
    gameIds: string[],
    { timeoutMs, urgent, versions }: GameDetailsOptions = {}
  ): Promise<BggGameDetails[]> {
    const deadline = timeoutMs === undefined ? undefined : Date.now() + timeoutMs;
    const results: BggGameDetails[] = [];

    // Split into batches of MAX_THINGS_PER_REQUEST
    for (let i = 0; i < gameIds.length; i += MAX_THINGS_PER_REQUEST) {
      const batch = gameIds.slice(i, i + MAX_THINGS_PER_REQUEST);
      const batchResults = await this.fetchThingDetails(batch, { deadline, urgent, versions });
      results.push(...batchResults);
    }

    return results;
  }

  /**
   * Fetch thing details for a batch of game IDs
   */
  private async fetchThingDetails(
    gameIds: string[],
    { deadline, urgent, versions }: { deadline?: number; urgent?: boolean; versions?: boolean }
  ): Promise<BggGameDetails[]> {
    const ids = gameIds.map(encodeURIComponent).join(",");
    const url = `${BGG_API_BASE}/thing?id=${ids}&stats=1${versions ? "&versions=1" : ""}`;
    const items = await this.fetchItems<ThingItem>(url, deadline, urgent);

    return items.map((item) => this.parseThingItem(item)).filter((x): x is BggGameDetails => x !== null);
  }

  /**
   * Parse a thing item from the XML response
   */
  private parseThingItem(item: ThingItem): BggGameDetails | null {
    try {
      const id = item["@_id"];
      const type = item["@_type"];

      if (!id) {
        return null;
      }

      // Get primary name
      const names = Array.isArray(item.name) ? item.name : item.name ? [item.name] : [];
      const primaryName = names.find((n) => n["@_type"] === "primary");
      const rawName = primaryName?.["@_value"] || names[0]?.["@_value"] || "";
      const name = decodeHtmlEntities(rawName);

      // Get year published (negative years are real: ancient games)
      const yearPublished = knownNumber(item.yearpublished?.["@_value"]);

      // Get description (strip HTML and decode entities), in full
      const description = item.description
        ? decodeHtmlEntities(stripHtml(item.description))
        : null;

      // Get image and thumbnail
      const image = item.image || null;
      const thumbnail = item.thumbnail || null;

      // Get rating and extended statistics
      let numRatings: number | null = null;
      let bggRank: number | null = null;

      const ratings = item.statistics?.ratings;
      const rating = knownDecimal(ratings?.average?.["@_value"]);
      // Weight/Complexity (averageweight)
      const weight = knownDecimal(ratings?.averageweight?.["@_value"]);
      if (ratings) {
        // Number of ratings (0 is a real count)
        const usersRated = ratings.usersrated?.["@_value"];
        if (usersRated) {
          numRatings = parseInt(usersRated, 10);
        }

        // BGG Rank (get the first/best rank)
        const ranks = ratings.ranks?.rank;
        if (ranks) {
          const ranksArray = Array.isArray(ranks) ? ranks : [ranks];
          // Find the "boardgame" rank (overall rank); "Not Ranked" becomes null
          const boardgameRank = ranksArray.find((r) => r["@_name"] === "boardgame");
          bggRank = knownNumber(boardgameRank?.["@_value"]);
        }
      }

      const minPlayers = knownNumber(item.minplayers?.["@_value"]);
      const maxPlayers = knownNumber(item.maxplayers?.["@_value"]);
      const minPlaytime = knownNumber(item.minplaytime?.["@_value"]);
      const maxPlaytime = knownNumber(item.maxplaytime?.["@_value"]);
      const minAge = knownNumber(item.minage?.["@_value"]);

      // Get categories, mechanics, designers, and relationships from links
      const links = Array.isArray(item.link) ? item.link : item.link ? [item.link] : [];

      const categories = links
        .filter((l) => l["@_type"] === "boardgamecategory")
        .map((l) => decodeHtmlEntities(l["@_value"]));

      const mechanics = links
        .filter((l) => l["@_type"] === "boardgamemechanic")
        .map((l) => decodeHtmlEntities(l["@_value"]));

      const designers = links
        .filter((l) => l["@_type"] === "boardgamedesigner")
        .map((l) => decodeHtmlEntities(l["@_value"]));

      const baseGameIds = links
        .filter((l) => l["@_type"] === "boardgameexpansion" && l["@_inbound"] === "true")
        .map((l) => l["@_id"]);

      const expansionIds = links
        .filter((l) => l["@_type"] === "boardgameexpansion" && l["@_inbound"] !== "true")
        .map((l) => l["@_id"]);

      const isExpansion = type === "boardgameexpansion";

      // Box art of the other editions, only sent with versions=1
      const versionImages = item.versions?.item;
      const galleryImages = versionImages
        ? [...new Set([image, ...[versionImages].flat().map((v) => v.image)])].filter(
            (url): url is string => !!url
          )
        : [];

      return {
        id,
        name,
        yearPublished,
        description,
        image,
        thumbnail,
        rating,
        minPlayers,
        maxPlayers,
        minPlaytime,
        maxPlaytime,
        minAge,
        categories,
        mechanics,
        isExpansion,
        baseGameIds,
        expansionIds,
        // Extended statistics
        numRatings,
        bggRank,
        weight,
        // Credits
        designers,
        galleryImages,
        playerCountPoll: parsePlayerCountPoll(item.poll),
      };
    } catch (error) {
      console.error("[XmlApi2Client] Error parsing thing item:", error);
      return null;
    }
  }

  /**
   * Get a user's owned collection
   */
  async getCollection(username: string): Promise<BggCollection> {
    const url = `${BGG_API_BASE}/collection?username=${encodeURIComponent(username)}&own=1&stats=1`;
    const { items, complete } = await this.fetchList<CollectionItem>(url);

    const games = items
      .map((item): BggCollectionItem | null => {
        try {
          const id = item["@_objectid"];
          const subtype = item["@_subtype"];

          if (!id) {
            return null;
          }

          // The name is text, with a sortindex attribute when from BGG
          const nameValue = Array.isArray(item.name) ? item.name[0] : item.name;
          const rawName =
            typeof nameValue === "string"
              ? nameValue
              : nameValue?.["#text"] || nameValue?.["@_value"] || "";
          const name = decodeHtmlEntities(rawName);

          const yearValue = Array.isArray(item.yearpublished)
            ? item.yearpublished[0]
            : item.yearpublished;
          const yearPublished = knownNumber(
            typeof yearValue === "object" ? yearValue["#text"] || yearValue["@_value"] : yearValue
          );

          return {
            id,
            name,
            yearPublished,
            isExpansion: subtype === "boardgameexpansion",
          };
        } catch (error) {
          console.error("[XmlApi2Client] Error parsing collection item:", error);
          return null;
        }
      })
      .filter((x): x is BggCollectionItem => x !== null);

    // A game dropped here would read as sold too
    return { games, complete: complete && games.length === items.length };
  }

  /** Everything a user logged that is public, page by page */
  async getPlays(username: string): Promise<BggPlayLog> {
    // An entry logged meanwhile moves the pages: each one counts once
    const entries = new Map<string, PlayEntry>();
    for (let page = 1; ; page++) {
      const url = `${BGG_API_BASE}/plays?username=${encodeURIComponent(username)}&page=${page}`;
      const { plays } = await this.fetchXml<{
        plays?: { play?: PlayEntry | PlayEntry[]; "@_total"?: string };
      }>(url, Date.now() + CALL_BUDGET_MS, false);
      if (plays === undefined) {
        const message = "BoardGameGeek returned an unexpected response";
        throw new BggError("BGG_UPSTREAM", message, undefined, true);
      }
      const sent = [plays.play ?? []].flat();
      for (const entry of sent) entries.set(entry["@_id"], entry);
      const total = Number(plays["@_total"]) || 0;
      if (sent.length === 0 || page * PLAYS_PER_PAGE >= total) {
        const parsed = [...entries.values()].flatMap((entry) => parsePlay(entry) ?? []);
        return { plays: parsed, complete: parsed.length >= total };
      }
    }
  }

  /**
   * Every game whose name has all the words, in BGG's order: the alphabet
   */
  async search(query: string, timeoutMs: number = SEARCH_BUDGET_MS): Promise<BggSearchHit[]> {
    const url = `${BGG_API_BASE}/search?query=${encodeURIComponent(query)}&type=boardgame,boardgameexpansion`;
    const items = await this.fetchItems<SearchItem>(url, Date.now() + timeoutMs, true);

    // BGG lists an expansion under both types, so a game can be there twice
    const hits = new Map<string, BggSearchHit>();
    for (const item of items) {
      const id = item["@_id"];
      if (!id) continue;
      const isExpansion = item["@_type"] === "boardgameexpansion";
      const known = hits.get(id);
      if (known) {
        known.isExpansion ||= isExpansion;
        continue;
      }
      const names = [item.name ?? []].flat();
      const name = names.find((n) => n["@_type"] === "primary") ?? names[0];
      hits.set(id, {
        id,
        name: decodeHtmlEntities(name?.["@_value"] ?? ""),
        yearPublished: knownNumber(item.yearpublished?.["@_value"]),
        isExpansion,
      });
    }
    return [...hits.values()];
  }

  /**
   * Get hot/trending games
   */
  async getHotGames(): Promise<BggHotItem[]> {
    const url = `${BGG_API_BASE}/hot?type=boardgame`;
    const items = await this.fetchItems<HotItem>(url);

    return items
      .map((item): BggHotItem | null => {
        try {
          const id = item["@_id"];

          if (!id) {
            return null;
          }

          // Handle name as array (from isArray config) or single object
          let rawName = "";
          if (Array.isArray(item.name)) {
            rawName = item.name[0]?.["@_value"] || "";
          } else if (item.name) {
            rawName = item.name["@_value"] || "";
          }
          const name = decodeHtmlEntities(rawName);

          // Handle yearpublished as array or single object
          const yearValue = Array.isArray(item.yearpublished)
            ? item.yearpublished[0]
            : item.yearpublished;
          const yearPublished = knownNumber(yearValue?.["@_value"]);

          // Handle thumbnail as array or single object
          let thumbnail: string | null = null;
          if (Array.isArray(item.thumbnail)) {
            thumbnail = item.thumbnail[0]?.["@_value"] || null;
          } else if (item.thumbnail) {
            thumbnail = item.thumbnail["@_value"] || null;
          }

          return {
            id,
            name,
            yearPublished,
            thumbnail,
          };
        } catch (error) {
          console.error("[XmlApi2Client] Error parsing hot item:", error);
          return null;
        }
      })
      .filter((x): x is BggHotItem => x !== null);
  }
}

// ============================================================================
// XML Response Types (internal)
// ============================================================================

interface ThingItem {
  "@_id": string;
  "@_type": string;
  name?: { "@_type": string; "@_value": string }[] | { "@_type": string; "@_value": string };
  yearpublished?: { "@_value": string };
  description?: string;
  image?: string;
  thumbnail?: string;
  minplayers?: { "@_value": string };
  maxplayers?: { "@_value": string };
  minplaytime?: { "@_value": string };
  maxplaytime?: { "@_value": string };
  minage?: { "@_value": string };
  link?: ThingLink[] | ThingLink;
  versions?: { item?: VersionItem[] | VersionItem };
  poll?: Poll[];
  statistics?: {
    ratings?: {
      average?: { "@_value": string };
      usersrated?: { "@_value": string };
      averageweight?: { "@_value": string };
      ranks?: {
        rank?: RankItem[] | RankItem;
      };
    };
  };
}

interface ThingLink {
  "@_type": string;
  "@_id": string;
  "@_value": string;
  "@_inbound"?: string;
}

type CollectionText = string | { "#text"?: string; "@_value"?: string };

interface CollectionItem {
  "@_objectid": string;
  "@_subtype": string;
  name?: CollectionText | CollectionText[];
  yearpublished?: CollectionText | CollectionText[];
}

interface SearchItem {
  "@_id": string;
  "@_type": string;
  name?: { "@_type": string; "@_value": string }[] | { "@_type": string; "@_value": string };
  yearpublished?: { "@_value": string };
}

interface HotItem {
  "@_id": string;
  name?: { "@_value": string }[] | { "@_value": string };
  yearpublished?: { "@_value": string }[] | { "@_value": string };
  thumbnail?: { "@_value": string }[] | { "@_value": string };
}

interface Poll {
  "@_name": string;
  results?: {
    "@_numplayers"?: string;
    result?: { "@_value": string; "@_numvotes": string }[];
  }[];
}

interface VersionItem {
  "@_id": string;
  image?: string;
  thumbnail?: string;
}

interface RankItem {
  "@_id": string;
  "@_name": string;
  "@_friendlyname": string;
  "@_value": string;
  "@_bayesaverage": string;
}
