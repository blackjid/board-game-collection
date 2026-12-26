import { XMLParser, XMLValidator } from "fast-xml-parser";
import { decode } from "html-entities";
import { BggError } from "./errors";
import type {
  BggClient,
  BggGameDetails,
  BggCollectionItem,
  BggSearchResult,
  BggHotItem,
} from "./types";

// ============================================================================
// XML API v2 Configuration
// ============================================================================

const BGG_API_BASE = "https://boardgamegeek.com/xmlapi2";
const DEFAULT_RATE_LIMIT_MS = 500; // 2 requests per second (500ms delay between requests)
const MAX_THINGS_PER_REQUEST = 20; // BGG limits to 20 items per thing request
const MAX_RETRIES = 4; // 429, 5xx and network errors
const MAX_QUEUED_RETRIES = 8; // 202: BGG queues collection exports (~1 minute total)
const RETRY_DELAY_MS = 2000;
const MAX_QUEUED_DELAY_MS = 15_000;
const MAX_RETRY_AFTER_MS = 60_000; // longer than this: give up and report it
// Total time per call, waits and retries included
const CALL_BUDGET_MS = 60_000;
const SEARCH_BUDGET_MS = 10_000; // someone is watching the spinner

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
  private readonly rateLimitMs: number;
  private lastRequestTime = 0;

  constructor(token: string, rateLimitMs: number = DEFAULT_RATE_LIMIT_MS) {
    this.token = token;
    this.rateLimitMs = rateLimitMs;
  }

  /**
   * Make a rate-limited fetch request with authentication
   */
  private async rateLimitedFetch(url: string, signal: AbortSignal): Promise<Response> {
    // Reserve the slot before waiting, so concurrent calls line up
    const now = Date.now();
    const slot = Math.max(now, this.lastRequestTime + this.rateLimitMs);
    this.lastRequestTime = slot;

    if (slot > now) {
      await sleep(slot - now);
    }

    return fetch(url, {
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/xml",
      },
      signal,
    });
  }

  /**
   * Fetch with retry logic for 202 (queued), 429 (rate limit), 5xx and network
   * errors. Returns the body of a 200 response, otherwise throws a BggError.
   */
  private async fetchWithRetry(url: string, deadline: number): Promise<string> {
    let queued = 0;
    let failures = 0;

    for (;;) {
      let response: Response;
      // Also cuts off a request that hangs
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), Math.max(deadline - Date.now(), 0));
      try {
        response = await this.rateLimitedFetch(url, abort.signal);
        // Log rate limit headers for debugging (if present)
        logRateLimitInfo(response, url);
        if (response.status === 200) {
          return await response.text();
        }
      } catch (error) {
        const reason = abort.signal.aborted
          ? "timed out"
          : error instanceof Error
            ? error.message
            : String(error);
        const delay = RETRY_DELAY_MS * Math.pow(2, failures);
        if (++failures >= MAX_RETRIES || Date.now() + delay >= deadline) {
          throw new BggError("BGG_UPSTREAM", `Could not reach BoardGameGeek: ${reason}`);
        }
        await sleep(delay);
        continue;
      } finally {
        clearTimeout(timer);
      }

      const { status } = response;

      if (status === 401 || status === 403) {
        throw new BggError(
          "BGG_AUTH",
          `BoardGameGeek rejected the API token (HTTP ${status}). Check BGG_TOKEN.`
        );
      }

      if (status !== 202 && status !== 429 && status < 500) {
        throw new BggError("BGG_UPSTREAM", `BoardGameGeek request failed (HTTP ${status})`);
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
  private async fetchItems<T>(
    url: string,
    deadline = Date.now() + CALL_BUDGET_MS
  ): Promise<T[]> {
    const xmlString = await this.fetchWithRetry(url, deadline);

    let data: {
      items?: { item?: T[] | T; "@_totalitems"?: string };
      errors?: { error?: { message?: unknown } | { message?: unknown }[] };
    };
    try {
      // The parser accepts truncated documents, so validate first
      if (XMLValidator.validate(xmlString) !== true) {
        throw new Error("invalid XML");
      }
      data = xmlParser.parse(xmlString);
    } catch (error) {
      console.error("[XmlApi2Client] XML parsing error:", error);
      throw new BggError("BGG_UPSTREAM", "BoardGameGeek returned an unreadable response");
    }

    if (data.errors) {
      const first = [data.errors.error].flat()[0];
      const message = String(first?.message ?? "unknown error");
      if (/invalid username/i.test(message)) {
        throw new BggError("BGG_INVALID_USER", "BoardGameGeek does not know that username");
      }
      throw new BggError("BGG_UPSTREAM", `BoardGameGeek error: ${message}`);
    }

    // An empty <items></items> parses to "", so test for the key, not the value
    if (data.items === undefined) {
      throw new BggError("BGG_UPSTREAM", "BoardGameGeek returned an unexpected response");
    }

    const item = data.items.item;
    if (!item) {
      if (Number(data.items["@_totalitems"]) > 0) {
        throw new BggError("BGG_UPSTREAM", "BoardGameGeek returned an incomplete list");
      }
      return [];
    }
    return Array.isArray(item) ? item : [item];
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
    { timeoutMs }: { timeoutMs?: number } = {}
  ): Promise<BggGameDetails[]> {
    const deadline = timeoutMs === undefined ? undefined : Date.now() + timeoutMs;
    const results: BggGameDetails[] = [];

    // Split into batches of MAX_THINGS_PER_REQUEST
    for (let i = 0; i < gameIds.length; i += MAX_THINGS_PER_REQUEST) {
      const batch = gameIds.slice(i, i + MAX_THINGS_PER_REQUEST);
      const batchResults = await this.fetchThingDetails(batch, deadline);
      results.push(...batchResults);
    }

    return results;
  }

  /**
   * Fetch thing details for a batch of game IDs
   */
  private async fetchThingDetails(
    gameIds: string[],
    deadline?: number
  ): Promise<BggGameDetails[]> {
    const url = `${BGG_API_BASE}/thing?id=${gameIds.map(encodeURIComponent).join(",")}&stats=1`;
    const items = await this.fetchItems<ThingItem>(url, deadline);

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
        .map((l) => l["@_value"]);

      const mechanics = links
        .filter((l) => l["@_type"] === "boardgamemechanic")
        .map((l) => l["@_value"]);

      const designers = links
        .filter((l) => l["@_type"] === "boardgamedesigner")
        .map((l) => l["@_value"]);

      const baseGameIds = links
        .filter((l) => l["@_type"] === "boardgameexpansion" && l["@_inbound"] === "true")
        .map((l) => l["@_id"]);

      const expansionIds = links
        .filter((l) => l["@_type"] === "boardgameexpansion" && l["@_inbound"] !== "true")
        .map((l) => l["@_id"]);

      const isExpansion = type === "boardgameexpansion";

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
      };
    } catch (error) {
      console.error("[XmlApi2Client] Error parsing thing item:", error);
      return null;
    }
  }

  /**
   * Get a user's owned collection
   */
  async getCollection(username: string): Promise<BggCollectionItem[]> {
    const url = `${BGG_API_BASE}/collection?username=${encodeURIComponent(username)}&own=1&stats=1`;
    const items = await this.fetchItems<CollectionItem>(url);

    return items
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
  }

  /**
   * Get gallery images for a game (version/edition box art)
   * Uses versions=1 parameter to get images for all editions/versions
   * These are used for thumbnail selection (availableImages)
   */
  async getGalleryImages(gameId: string): Promise<string[]> {
    const url = `${BGG_API_BASE}/thing?id=${encodeURIComponent(gameId)}&versions=1`;
    const items = await this.fetchItems<{
      image?: string;
      versions?: { item?: VersionItem[] | VersionItem };
    }>(url);

    const images = new Set<string>();

    for (const item of items) {
      // Add main game image
      if (item.image) {
        images.add(item.image);
      }

      // Add version images
      if (item.versions?.item) {
        const versions = Array.isArray(item.versions.item)
          ? item.versions.item
          : [item.versions.item];

        for (const version of versions) {
          if (version.image) {
            images.add(version.image);
          }
        }
      }
    }

    return Array.from(images);
  }

  /**
   * Search for games by name
   */
  async search(query: string, limit: number = 15): Promise<BggSearchResult[]> {
    const url = `${BGG_API_BASE}/search?query=${encodeURIComponent(query)}&type=boardgame,boardgameexpansion`;
    const deadline = Date.now() + SEARCH_BUDGET_MS;
    const items = await this.fetchItems<SearchItem>(url, deadline);

    // Limit results
    const limitedItems = items.slice(0, limit);

    // Search results don't include thumbnails, need to fetch from thing API
    // For efficiency, we batch fetch details for all items
    const gameIds = limitedItems.map((item) => item["@_id"]).filter(Boolean);
    const details = await this.getGamesDetails(gameIds, {
      timeoutMs: deadline - Date.now(),
    }).catch((error) => {
      console.error("[XmlApi2Client] Thumbnails unavailable for search:", error);
      return [];
    });
    const detailsMap = new Map(details.map((d) => [d.id, d]));

    return limitedItems
      .map((item): BggSearchResult | null => {
        try {
          const id = item["@_id"];
          const type = item["@_type"];

          if (!id) {
            return null;
          }

          // Get name from name element
          const names = Array.isArray(item.name) ? item.name : item.name ? [item.name] : [];
          const primaryName = names.find((n) => n["@_type"] === "primary");
          const rawName = primaryName?.["@_value"] || names[0]?.["@_value"] || "";
          const name = decodeHtmlEntities(rawName);

          const yearPublished = knownNumber(item.yearpublished?.["@_value"]);

          // Get thumbnail from cached details
          const gameDetails = detailsMap.get(id);

          return {
            id,
            name,
            yearPublished,
            thumbnail: gameDetails?.thumbnail || null,
            isExpansion: type === "boardgameexpansion",
          };
        } catch (error) {
          console.error("[XmlApi2Client] Error parsing search item:", error);
          return null;
        }
      })
      .filter((x): x is BggSearchResult => x !== null);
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
