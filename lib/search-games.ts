import { normalizeForSearch } from "@/lib/utils";

/** One game in the search that is on every page of a phone */
export interface SearchGame {
  id: string;
  name: string;
  image: string | null;
  rating: number | null;
  /** For signed-in viewers only */
  plays?: number;
}

/** The games whose name has the text, as the home page's search; those that start with it first */
export function searchGames(games: SearchGame[], text: string): SearchGame[] {
  const query = normalizeForSearch(text.trim());
  if (!query) return games;
  const found = games
    .map((game) => ({ game, at: normalizeForSearch(game.name).indexOf(query) }))
    .filter(({ at }) => at >= 0);
  return [...found.filter(({ at }) => at === 0), ...found.filter(({ at }) => at > 0)].map(({ game }) => game);
}
