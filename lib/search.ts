import { getDisplayImage } from "@/lib/game-data";
import { getActiveGames } from "@/lib/games";
import { getPlaySummaries } from "@/lib/play-summary";
import type { SearchGame } from "@/lib/search-games";
import type { Visibility } from "@/lib/visibility";

/** The games on the home page, as small as the phone's search needs them. Play counts are private */
export async function getSearchGames(visibility: Visibility | null, signedIn: boolean): Promise<SearchGame[]> {
  const [games, plays] = await Promise.all([
    getActiveGames(visibility),
    signedIn ? getPlaySummaries() : null,
  ]);
  return games.map((game) => ({
    id: game.id,
    name: game.name,
    image: getDisplayImage(game),
    rating: game.rating,
    ...(plays && { plays: plays.get(game.id)?.count ?? 0 }),
  }));
}
