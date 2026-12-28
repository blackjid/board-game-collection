import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearBggSearchCache, searchBggGames } from "./bgg-search";

const client = { search: vi.fn(), getGamesDetails: vi.fn() };
vi.mock("./bgg", () => ({ getBggClient: () => client }));

const hit = (id: string, name: string, isExpansion = false) => ({ id, name, yearPublished: null, isExpansion });

/** What BGG knows: names by query, and each game's designers and votes */
function bgg(names: Record<string, ReturnType<typeof hit>[]>, details: Record<string, { designers?: string[]; numRatings?: number }> = {}) {
  client.search.mockImplementation(async (query: string) => names[query] ?? []);
  client.getGamesDetails.mockImplementation(async (ids: string[]) =>
    ids.map((id) => ({ id, thumbnail: `${id}.jpg`, designers: [], numRatings: 0, ...details[id] }))
  );
}
const ids = (page: { games: { id: string }[] }) => page.games.map((game) => game.id);
const filler = (n: number) => Array.from({ length: n }, (_, i) => hit(`f${i}`, `1916: War in the Age of ${i}`));

beforeEach(() => {
  vi.clearAllMocks();
  clearBggSearchCache();
});

describe("searchBggGames by name", () => {
  it("puts the best matches first, however far down BGG's alphabet", async () => {
    bgg({
      "age of war": [...filler(30), hit("x", "Age of War: More", true), hit("p", "Age of War: The Duel"), hit("c", "The Age of War"), hit("e", "Âge of War!")],
    });

    const page = await searchBggGames({ q: "age of war" });

    expect(ids(page).slice(0, 4)).toEqual(["e", "p", "x", "c"]);
    expect(page.games).toHaveLength(20);
    expect(page.more).toEqual({ q: "age of war", offset: 20 });
  });

  it("puts the best known of several games with the same name first", async () => {
    bgg({ "age of war": [hit("a", "Age of War"), hit("b", "Age of War")] }, { b: { numRatings: 5000 } });

    expect(ids(await searchBggGames({ q: "age of war" }))).toEqual(["b", "a"]);
  });

  it("asks BGG once for a repeated search, and shares the names between pages", async () => {
    bgg({ war: filler(30) });

    await searchBggGames({ q: "war" });
    await searchBggGames({ q: "War " });
    const second = await searchBggGames({ q: "war", offset: 20 });

    expect(second.games).toHaveLength(10);
    expect(second.more).toBeNull();
    expect(client.search).toHaveBeenCalledTimes(1);
    expect(client.getGamesDetails).toHaveBeenCalledTimes(2);
  });

  it("keeps the names when the details fail, and asks for them again next time", async () => {
    bgg({ catan: [hit("13", "Catan")] });
    client.getGamesDetails.mockRejectedValueOnce(new Error("down"));

    expect((await searchBggGames({ q: "catan" })).games).toMatchObject([{ id: "13", thumbnail: null }]);
    expect((await searchBggGames({ q: "catan" })).games).toMatchObject([{ id: "13", thumbnail: "13.jpg" }]);
  });

  it("does not remember an empty answer or a failure", async () => {
    bgg({});
    await searchBggGames({ q: "catan" });
    client.search.mockRejectedValueOnce(new Error("down"));
    await expect(searchBggGames({ q: "catan" })).rejects.toThrow("down");
    bgg({ catan: [hit("13", "Catan")] });

    expect(ids(await searchBggGames({ q: "catan" }))).toEqual(["13"]);
  });
});

describe("searchBggGames by name and designer", () => {
  const known = { "age of war": [hit("a", "Age of War"), hit("k", "Age of War"), hit("o", "Age of War: Other")] };
  const by = { a: { designers: ["Somebody Else"] }, k: { designers: ["Reiner Knizia"] } };

  it.each(["age of war knizia", "age of war reiner knizia", "Knizia age of war", "reiner knizia age of war"])(
    "finds the designer's game for %s",
    async (q) => {
      // BGG answers in lower and upper case alike
      bgg(known, by);
      const page = await searchBggGames({ q });
      expect(ids(page)).toEqual(["k"]);
      expect(page.games[0].designers).toEqual(["Reiner Knizia"]);
    }
  );

  it("prefers a game whose name has all the words", async () => {
    bgg({ "decathlon knizia": [hit("d", "Reiner Knizia's Decathlon")] });

    expect(ids(await searchBggGames({ q: "decathlon knizia" }))).toEqual(["d"]);
    expect(client.search).toHaveBeenCalledTimes(1);
  });

  it("looks at 100 games at a time, and goes on from there", async () => {
    bgg({ war: [...filler(130), hit("k", "Some War of 1900")] }, { k: { designers: ["Reiner Knizia"] } });

    const first = await searchBggGames({ q: "war knizia" });
    expect(first).toEqual({ games: [], more: { q: "war", designer: "knizia", offset: 100 } });

    const next = await searchBggGames(first.more!);
    expect(ids(next)).toEqual(["k"]);
    expect(next.more).toBeNull();
  });

  it("reports a failure instead of finding nothing", async () => {
    bgg(known, by);
    client.getGamesDetails.mockRejectedValue(new Error("down"));
    await expect(searchBggGames({ q: "age of war knizia" })).rejects.toThrow("down");
  });

  it("goes on from the last games it could look at", async () => {
    bgg({ war: filler(60) });
    const answer = client.getGamesDetails.getMockImplementation()!;
    client.getGamesDetails.mockImplementationOnce(answer).mockRejectedValueOnce(new Error("slow"));

    const page = await searchBggGames({ q: "war knizia" });

    expect(page).toEqual({ games: [], more: { q: "war", designer: "knizia", offset: 20 } });
  });

  it("fails on a later page BGG has nothing for, so it can be asked for again", async () => {
    bgg({});
    await expect(searchBggGames({ q: "war", offset: 20 })).rejects.toThrow("without results");
    await expect(searchBggGames({ q: "war", designer: "knizia", offset: 100 })).rejects.toThrow("without results");
  });

  it("stops asking once the search was given up", async () => {
    bgg({ war: filler(100) });
    const search = new AbortController();
    const answer = client.getGamesDetails.getMockImplementation()!;
    client.getGamesDetails.mockImplementationOnce((ids: string[]) => (search.abort(), answer(ids)));

    await expect(searchBggGames({ q: "war knizia", signal: search.signal })).rejects.toThrow();
    expect(client.getGamesDetails).toHaveBeenCalledTimes(1);
  });

  it("finds nothing for words that are neither", async () => {
    bgg(known, by);
    expect(await searchBggGames({ q: "age of war nobody" })).toEqual({ games: [], more: null });
  });
});
