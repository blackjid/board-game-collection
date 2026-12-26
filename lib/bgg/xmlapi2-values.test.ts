import { describe, it, expect, vi, beforeEach } from "vitest";
import { XmlApi2Client } from "./xmlapi2-client";

const respond = (body: string) =>
  ({
    status: 200,
    text: () => Promise.resolve(body),
    headers: { get: () => null },
  }) as unknown as Response;

const longText = "word ".repeat(400).trim();

const THING = `<?xml version="1.0" encoding="utf-8"?>
<items termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
  <item type="boardgame" id="17405">
    <thumbnail>https://cf.geekdo-images.com/t.jpg</thumbnail>
    <image>https://cf.geekdo-images.com/i.jpg</image>
    <name type="primary" sortindex="1" value="1846" />
    <description>${longText}&amp;#10;&amp;#10;Second &amp;mdash; paragraph</description>
    <yearpublished value="0" />
    <minplayers value="0" />
    <maxplayers value="0" />
    <minplaytime value="0" />
    <maxplaytime value="0" />
    <minage value="0" />
    <link type="boardgamecategory" id="1034" value="Trains" />
    <statistics page="1">
      <ratings>
        <usersrated value="0" />
        <average value="0" />
        <ranks>
          <rank type="subtype" id="1" name="boardgame" friendlyname="Board Game Rank" value="Not Ranked" bayesaverage="Not Ranked" />
        </ranks>
        <averageweight value="0" />
      </ratings>
    </statistics>
  </item>
</items>`;

const COLLECTION = `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<items totalitems="3" termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
  <item objecttype="thing" objectid="17405" subtype="boardgame" collid="1">
    <name sortindex="1">1846</name>
    <yearpublished>2005</yearpublished>
    <status own="1" />
  </item>
  <item objecttype="thing" objectid="2" subtype="boardgame" collid="2">
    <name sortindex="1">007</name>
    <yearpublished>0</yearpublished>
  </item>
  <item objecttype="thing" objectid="2399" subtype="boardgame" collid="3">
    <name sortindex="1">Senet</name>
    <yearpublished>-3500</yearpublished>
  </item>
</items>`;

describe("XmlApi2Client values", () => {
  const client = new XmlApi2Client("token", 0);

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it("keeps numeric titles as text in a collection", async () => {
    vi.mocked(fetch).mockResolvedValue(respond(COLLECTION));

    const { games } = await client.getCollection("u");

    expect(games.map((g) => [g.name, g.yearPublished])).toEqual([
      ["1846", 2005],
      ["007", null],
      ["Senet", -3500],
    ]);
  });

  it("stores null for BGG's zero placeholders and keeps the whole description", async () => {
    vi.mocked(fetch).mockResolvedValue(respond(THING));

    const game = await client.getGameDetails("17405");

    expect(game).toMatchObject({
      name: "1846",
      yearPublished: null,
      rating: null,
      weight: null,
      bggRank: null,
      numRatings: 0,
      minPlayers: null,
      maxPlayers: null,
      minPlaytime: null,
      maxPlaytime: null,
      minAge: null,
    });
    expect(game!.description).toBe(`${longText}\n\nSecond — paragraph`);
  });
});
