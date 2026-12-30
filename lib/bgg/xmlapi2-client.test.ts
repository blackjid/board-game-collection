import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { XmlApi2Client, decodeHtmlEntities } from "./xmlapi2-client";

/**
 * Create a mock Response with proper headers
 */
function createMockResponse(
  status: number,
  body: string,
  headers: Record<string, string> = {}
): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: () => Promise.resolve(body),
    headers: {
      get: (name: string) => headers[name] ?? null,
    },
  } as unknown as Response;
}

describe("lib/bgg/xmlapi2-client", () => {
  let client: XmlApi2Client;
  const mockToken = "test-bearer-token";

  beforeEach(() => {
    vi.clearAllMocks();
    // Use a short rate limit for tests
    client = new XmlApi2Client(mockToken, 0);
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  // ============================================================================
  // Constructor and Authentication
  // ============================================================================

  describe("constructor", () => {
    it("should set clientType to xmlapi2", () => {
      expect(client.clientType).toBe("xmlapi2");
    });
  });

  // ============================================================================
  // getGameDetails
  // ============================================================================

  describe("getGameDetails", () => {
    it("should fetch and parse game details from XML API", async () => {
      const xmlResponse = `<?xml version="1.0" encoding="utf-8"?>
        <items>
          <item type="boardgame" id="174430">
            <name type="primary" value="Gloomhaven" />
            <yearpublished value="2017" />
            <description>A game of Euro-inspired tactical combat</description>
            <image>https://cf.geekdo-images.com/image.jpg</image>
            <thumbnail>https://cf.geekdo-images.com/thumb.jpg</thumbnail>
            <minplayers value="1" />
            <maxplayers value="4" />
            <minplaytime value="60" />
            <maxplaytime value="120" />
            <minage value="14" />
            <link type="boardgamecategory" id="1022" value="Adventure" />
            <link type="boardgamecategory" id="1041" value="Children&amp;#039;s Game" />
            <link type="boardgamemechanic" id="2023" value="Cooperative Game" />
            <statistics>
              <ratings>
                <average value="8.71" />
              </ratings>
            </statistics>
          </item>
        </items>`;

      vi.mocked(global.fetch).mockResolvedValue(createMockResponse(200, xmlResponse));

      const result = await client.getGameDetails("174430");

      expect(global.fetch).toHaveBeenCalledWith(
        "https://boardgamegeek.com/xmlapi2/thing?id=174430&stats=1",
        expect.objectContaining({
          headers: {
            Authorization: `Bearer ${mockToken}`,
            Accept: "application/xml",
          },
        })
      );

      expect(result).not.toBeNull();
      expect(result?.id).toBe("174430");
      expect(result?.name).toBe("Gloomhaven");
      expect(result?.yearPublished).toBe(2017);
      expect(result?.minPlayers).toBe(1);
      expect(result?.maxPlayers).toBe(4);
      expect(result?.minPlaytime).toBe(60);
      expect(result?.maxPlaytime).toBe(120);
      expect(result?.minAge).toBe(14);
      expect(result?.rating).toBe(8.7);
      expect(result?.categories).toEqual(["Adventure", "Children's Game"]);
      expect(result?.mechanics).toContain("Cooperative Game");
      expect(result?.isExpansion).toBe(false);
    });

    it("should throw when API returns error", async () => {
      vi.mocked(global.fetch).mockResolvedValue(createMockResponse(404, "Not Found"));

      await expect(client.getGameDetails("invalid-id")).rejects.toMatchObject({
        code: "BGG_UPSTREAM",
      });
    });

    it("should retry on 202 (queued) response", async () => {
      const xmlResponse = `<?xml version="1.0" encoding="utf-8"?>
        <items>
          <item type="boardgame" id="1">
            <name type="primary" value="Test Game" />
          </item>
        </items>`;

      // First call returns 202, second returns 200
      vi.mocked(global.fetch)
        .mockResolvedValueOnce(createMockResponse(202, "Queued"))
        .mockResolvedValueOnce(createMockResponse(200, xmlResponse));

      vi.useFakeTimers();
      const request = client.getGameDetails("1");
      await vi.runAllTimersAsync();
      const result = await request;
      vi.useRealTimers();

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(result).not.toBeNull();
      expect(result?.name).toBe("Test Game");
    });

    it("should identify expansions correctly", async () => {
      const xmlResponse = `<?xml version="1.0" encoding="utf-8"?>
        <items>
          <item type="boardgameexpansion" id="12345">
            <name type="primary" value="Test Expansion" />
            <link type="boardgameexpansion" id="100" value="Base Game" inbound="true" />
          </item>
        </items>`;

      vi.mocked(global.fetch).mockResolvedValue(createMockResponse(200, xmlResponse));

      const result = await client.getGameDetails("12345");

      expect(result?.isExpansion).toBe(true);
      expect(result?.baseGameIds).toContain("100");
    });
  });

  // ============================================================================
  // getGamesDetails
  // ============================================================================

  describe("getGamesDetails", () => {
    it("should batch requests for more than 20 games", async () => {
      const createXmlResponse = (ids: string[]) => `<?xml version="1.0" encoding="utf-8"?>
        <items>
          ${ids.map((id) => `<item type="boardgame" id="${id}"><name type="primary" value="Game ${id}" /></item>`).join("")}
        </items>`;

      // Generate 25 game IDs
      const gameIds = Array.from({ length: 25 }, (_, i) => String(i + 1));

      vi.mocked(global.fetch)
        .mockResolvedValueOnce(createMockResponse(200, createXmlResponse(gameIds.slice(0, 20))))
        .mockResolvedValueOnce(createMockResponse(200, createXmlResponse(gameIds.slice(20))));

      const results = await client.getGamesDetails(gameIds);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(results).toHaveLength(25);
    });
  });

  // ============================================================================
  // getCollection
  // ============================================================================

  describe("getCollection", () => {
    it("should fetch and parse collection from XML API", async () => {
      const xmlResponse = `<?xml version="1.0" encoding="utf-8"?>
        <items>
          <item objectid="174430" subtype="boardgame">
            <name>Gloomhaven</name>
            <yearpublished>2017</yearpublished>
          </item>
          <item objectid="12345" subtype="boardgameexpansion">
            <name>Some Expansion</name>
            <yearpublished>2020</yearpublished>
          </item>
        </items>`;

      vi.mocked(global.fetch).mockResolvedValue(createMockResponse(200, xmlResponse));

      const { games: result } = await client.getCollection("testuser");

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("collection?username=testuser&own=1"),
        expect.any(Object)
      );

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe("174430");
      expect(result[0].name).toBe("Gloomhaven");
      expect(result[0].yearPublished).toBe(2017);
      expect(result[0].isExpansion).toBe(false);
      expect(result[1].isExpansion).toBe(true);
    });

    it("should return empty array when collection is empty", async () => {
      const xmlResponse = `<?xml version="1.0" encoding="utf-8"?><items></items>`;

      vi.mocked(global.fetch).mockResolvedValue(createMockResponse(200, xmlResponse));

      const { games: result } = await client.getCollection("emptyuser");

      expect(result).toEqual([]);
    });
  });

  // ============================================================================
  // Play log
  // ============================================================================

  describe("getPlays", () => {
    const log = (total: number, plays: string) =>
      createMockResponse(200, `<?xml version="1.0" encoding="utf-8"?><plays username="u" total="${total}" page="1">${plays}</plays>`);
    const play = (id: number, attributes = 'date="2023-02-15" quantity="1" length="0" incomplete="0"', rest = "") =>
      `<play id="${id}" ${attributes}><item name="Bohnanza" objecttype="thing" objectid="11"><subtypes><subtype value="boardgame" /></subtypes></item>${rest}</play>`;

    it("reads what the entries say", async () => {
      vi.mocked(global.fetch).mockResolvedValue(
        log(2, play(1, 'date="2023-02-15" quantity="3" length="62" incomplete="1" location="Caf&#233;"',
          `<comments>Fun! #BGGCatalog</comments><players>
            <player username="" name="Ann" score="12" win="1" />
            <player username="" name="Bob" score="null" win="0" />
            <player username="cy" name="" score="" win="0" />
            <player username="" name="" score="" win="0" /></players>`) +
          play(2, 'date="0000-00-00" quantity="0" length="0" incomplete="0" location=""'))
      );

      const { plays, complete } = await client.getPlays("a b");

      expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("plays?username=a%20b&page=1"), expect.anything());
      expect(complete).toBe(true);
      expect(plays).toEqual([
        {
          id: "1", date: "2023-02-15", quantity: 3, minutes: 62, incomplete: true, location: "Café", comments: "Fun!",
          game: { id: "11", name: "Bohnanza", isExpansion: false },
          players: [
            { name: "Ann", score: 12, isWinner: true },
            { name: "Bob", score: null, isWinner: false },
            { name: "cy", score: null, isWinner: false },
          ],
        },
        expect.objectContaining({ id: "2", date: null, quantity: 1, minutes: null, location: null, comments: null, players: [] }),
      ]);
    });

    it("reads every page, and says when some are missing", async () => {
      const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => play(from + i)).join("");
      vi.mocked(global.fetch)
        .mockResolvedValueOnce(log(103, page(1, 100)))
        .mockResolvedValueOnce(log(103, page(100, 2)));
      const { plays, complete } = await client.getPlays("u");
      expect(plays).toHaveLength(101);
      expect(complete).toBe(false);
    });

    it("knows an empty log from an unknown user", async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(log(0, ""));
      expect(await client.getPlays("u")).toEqual({ plays: [], complete: true });

      vi.mocked(global.fetch).mockResolvedValueOnce(
        createMockResponse(200, `<?xml version="1.0" encoding="utf-8"?><div class='messagebox error'>Invalid object or user</div>`)
      );
      await expect(client.getPlays("nobody")).rejects.toMatchObject({ code: "BGG_INVALID_USER" });
    });
  });

  // ============================================================================
  // suggested_numplayers poll
  // ============================================================================

  describe("player count poll", () => {
    const row = (players: string, best: number, rec: number, not: number) =>
      `<results numplayers="${players}">
        <result value="Best" numvotes="${best}" />
        <result value="Recommended" numvotes="${rec}" />
        <result value="Not Recommended" numvotes="${not}" />
      </results>`;

    // As documented for thing items, with the other polls BGG sends along
    const pollOf = async (totalvotes: number, rows: string) => {
      vi.mocked(global.fetch).mockResolvedValue(
        createMockResponse(
          200,
          `<?xml version="1.0" encoding="utf-8"?>
          <items termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
            <item type="boardgame" id="13">
              <name type="primary" sortindex="1" value="CATAN" />
              <poll name="suggested_numplayers" title="User Suggested Number of Players" totalvotes="${totalvotes}">
                ${rows}
              </poll>
              <poll-summary name="suggested_numplayers" title="User Suggested Number of Players">
                <result name="bestwith" value="Best with 4 players" />
                <result name="recommmendedwith" value="Recommended with 3–4 players" />
              </poll-summary>
              <poll name="suggested_playerage" title="User Suggested Player Age" totalvotes="1">
                <results><result value="8" numvotes="1" /></results>
              </poll>
            </item>
          </items>`
        )
      );
      return (await client.getGameDetails("13"))?.playerCountPoll;
    };

    it("keeps the votes per player count", async () => {
      const poll = await pollOf(
        900,
        row("1", 0, 2, 600) + row("2", 4, 50, 700) + row("3", 200, 500, 60) + row("4+", 0, 0, 0)
      );

      expect(poll).toEqual([
        ["1", 0, 2, 600],
        ["2", 4, 50, 700],
        ["3", 200, 500, 60],
      ]);
    });

    it("is null without votes", async () => {
      expect(await pollOf(0, `<results numplayers="1+"></results>`)).toBeNull();
    });
  });

  // ============================================================================
  // Version images (versions=1)
  // ============================================================================

  describe("version images", () => {
    const thing = (versions: string) => `<?xml version="1.0" encoding="utf-8"?>
      <items>
        <item type="boardgame" id="174430">
          <name type="primary" value="Gloomhaven" />
          <image>https://cf.geekdo-images.com/main.jpg</image>
          ${versions}
        </item>
      </items>`;
    const version = (id: number, image: string) =>
      `<item type="boardgameversion" id="${id}">
        <image>https://cf.geekdo-images.com/${image}</image>
        <link type="boardgameversion" id="174430" value="Gloomhaven" inbound="true" />
      </item>`;

    const gallery = async (versions: string) => {
      vi.mocked(global.fetch).mockResolvedValue(createMockResponse(200, thing(versions)));
      const [game] = await client.getGamesDetails(["174430"], { versions: true });
      return game.galleryImages;
    };

    it("asks for stats and versions in one request", async () => {
      const images = await gallery(
        `<versions>${version(1, "v1.jpg")}${version(2, "v2.jpg")}</versions>`
      );

      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(global.fetch).toHaveBeenCalledWith(
        "https://boardgamegeek.com/xmlapi2/thing?id=174430&stats=1&versions=1",
        expect.any(Object)
      );
      expect(images).toEqual(
        ["main.jpg", "v1.jpg", "v2.jpg"].map((i) => `https://cf.geekdo-images.com/${i}`)
      );
    });

    it("deduplicates", async () => {
      expect(
        await gallery(`<versions>${version(1, "main.jpg")}${version(2, "main.jpg")}</versions>`)
      ).toEqual(["https://cf.geekdo-images.com/main.jpg"]);
    });

    // So that a stored gallery is not shrunk to the main image
    it("is empty when no versions were sent", async () => {
      expect(await gallery("")).toEqual([]);
    });
  });

  // ============================================================================
  // search
  // ============================================================================

  describe("search", () => {
    const searchXml = (...items: [type: string, id: string, name: string][]) =>
      `<?xml version="1.0" encoding="utf-8"?><items total="${items.length}">${items
        .map(([type, id, name]) => `<item type="${type}" id="${id}"><name type="primary" value="${name}"/></item>`)
        .join("")}</items>`;

    it("returns every game found, without asking for details", async () => {
      const many = Array.from({ length: 40 }, (_, i): [string, string, string] => ["boardgame", `${i + 1}`, `War ${i}`]);
      vi.mocked(global.fetch).mockResolvedValue(createMockResponse(200, searchXml(...many)));

      const result = await client.search("war");

      expect(result).toHaveLength(40);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("search?query=war"), expect.any(Object));
    });

    it("lists a game once, as an expansion if BGG says so anywhere", async () => {
      vi.mocked(global.fetch).mockResolvedValue(
        createMockResponse(200, searchXml(["boardgame", "926", "Catan: Seafarers"], ["boardgame", "13", "Catan"], ["boardgameexpansion", "926", "Catan: Seafarers"]))
      );

      expect(await client.search("catan")).toEqual([
        { id: "926", name: "Catan: Seafarers", yearPublished: null, isExpansion: true },
        { id: "13", name: "Catan", yearPublished: null, isExpansion: false },
      ]);
    });
  });

  // ============================================================================
  // getHotGames
  // ============================================================================

  describe("getHotGames", () => {
    it("should fetch hot games from XML API", async () => {
      const xmlResponse = `<?xml version="1.0" encoding="utf-8"?>
        <items>
          <item id="174430" rank="1">
            <name value="Gloomhaven" />
            <yearpublished value="2017" />
            <thumbnail value="https://example.com/thumb.jpg" />
          </item>
          <item id="12345" rank="2">
            <name value="Another Game" />
          </item>
        </items>`;

      vi.mocked(global.fetch).mockResolvedValue(createMockResponse(200, xmlResponse));

      const result = await client.getHotGames();

      expect(global.fetch).toHaveBeenCalledWith(
        "https://boardgamegeek.com/xmlapi2/hot?type=boardgame",
        expect.any(Object)
      );

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe("174430");
      expect(result[0].name).toBe("Gloomhaven");
      expect(result[0].yearPublished).toBe(2017);
      expect(result[0].thumbnail).toBe("https://example.com/thumb.jpg");
    });
  });

  // ============================================================================
  // decodeHtmlEntities
  // ============================================================================

  describe("decodeHtmlEntities", () => {
    it("should decode numeric HTML entities", () => {
      expect(decodeHtmlEntities("That&#039;s Not a Hat")).toBe("That's Not a Hat");
      expect(decodeHtmlEntities("Test &#39; quote")).toBe("Test ' quote");
      expect(decodeHtmlEntities("A&#x27;B")).toBe("A'B");
    });

    it("should decode named HTML entities", () => {
      expect(decodeHtmlEntities("&apos;Quote&apos;")).toBe("'Quote'");
      expect(decodeHtmlEntities("&quot;Double quote&quot;")).toBe('"Double quote"');
      expect(decodeHtmlEntities("A&amp;B")).toBe("A&B");
      expect(decodeHtmlEntities("&lt;tag&gt;")).toBe("<tag>");
      // &nbsp; decodes to non-breaking space (U+00A0), not regular space
      expect(decodeHtmlEntities("Space&nbsp;here")).toBe("Space\u00A0here");
      // Curly quotes (left/right double quotation marks)
      expect(decodeHtmlEntities("&ldquo;apple&rdquo;")).toBe("\u201Capple\u201D");
      expect(decodeHtmlEntities("&lsquo;single&rsquo;")).toBe("\u2018single\u2019");
    });

    it("should handle mixed entities", () => {
      expect(decodeHtmlEntities("That&#039;s Not a Hat: Pop Culture")).toBe(
        "That's Not a Hat: Pop Culture"
      );
      expect(decodeHtmlEntities("&quot;Title&#039;s&quot; &amp; More")).toBe(
        '"Title\'s" & More'
      );
    });

    it("should return empty string for empty input", () => {
      expect(decodeHtmlEntities("")).toBe("");
    });

    it("should return unchanged text when no entities present", () => {
      expect(decodeHtmlEntities("Plain text")).toBe("Plain text");
      expect(decodeHtmlEntities("No entities here")).toBe("No entities here");
    });
  });
});
