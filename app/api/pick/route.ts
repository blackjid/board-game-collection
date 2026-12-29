import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCollectionSettings } from "@/lib/collections";
import { getCurrentUser } from "@/lib/auth";
import { getVisibility } from "@/lib/visibility";
import { homeGamesWhere } from "@/lib/games";
import { toPickerGame, transformGame, type PickerGame } from "@/lib/game-data";
import { withoutLent } from "@/lib/loans";
import { withLastPlayed } from "@/lib/play-summary";
import { IN_A_COLLECTION } from "@/lib/ownership";

interface ExperienceStats {
  totalGames: number;
  avgRating: number;
  totalPlaytimeHours: number;
  oldestGame: PickerGame | null;
  newestGame: PickerGame | null;
  shortestGame: PickerGame | null;
  longestGame: PickerGame | null;
  topCategory: string | null;
  topMechanic: string | null;
  persona: string;
}

function detectPersona(categoryCount: Record<string, number>): string {
  const sorted = Object.entries(categoryCount).sort((a, b) => b[1] - a[1]);
  if (sorted.length === 0) return "The Collector";

  const top = sorted[0][0].toLowerCase();

  if (top.includes("strategy")) return "The Strategist";
  if (top.includes("party")) return "The Party Host";
  if (top.includes("family")) return "The Family Gamer";
  if (top.includes("war") || top.includes("fighting")) return "The Commander";
  if (top.includes("adventure") || top.includes("exploration")) return "The Explorer";
  if (top.includes("puzzle") || top.includes("abstract")) return "The Puzzle Master";
  if (top.includes("economic") || top.includes("trading")) return "The Tycoon";
  if (top.includes("card")) return "The Card Shark";
  if (top.includes("cooperative") || top.includes("team")) return "The Team Player";
  if (top.includes("trivia") || top.includes("word")) return "The Quiz Master";
  if (top.includes("dice") || top.includes("racing")) return "The Risk Taker";
  if (top.includes("horror") || top.includes("fantasy")) return "The Storyteller";

  return "The Collector";
}

/**
 * GET /api/pick
 * The games the viewer may pick from; `owned` marks the ones the home page lists
 */
export async function GET() {
  const settings = await getCollectionSettings();

  // Fetch all games that are in at least one collection, wishlists aside, and have been scraped
  const collectionGames = await prisma.collectionGame.findMany({
    include: {
      game: true,
    },
    where: {
      ...IN_A_COLLECTION,
      game: {
        lastScraped: { not: null },
      },
    },
  });

  // Deduplicate by game ID and collect unique games
  const gameMap = new Map<string, typeof collectionGames[0]["game"]>();
  const user = await getCurrentUser();
  const visibility = await getVisibility(user);
  for (const cg of collectionGames) {
    if (visibility && !visibility.ownedIds.has(cg.game.id)) continue;
    if (!gameMap.has(cg.game.id)) {
      gameMap.set(cg.game.id, cg.game);
    }
  }
  const rawGames = (await withoutLent(Array.from(gameMap.values()))).sort((a, b) => (b.rating || 0) - (a.rating || 0));

  const games = rawGames.map((game) => toPickerGame(transformGame(game)));

  const homeWhere = await homeGamesWhere();
  const home = homeWhere
    ? await prisma.collectionGame.findMany({ where: homeWhere, select: { gameId: true } })
    : [];
  const ownedIds = new Set(home.map((cg) => cg.gameId));

  // Calculate stats
  const gamesWithRating = games.filter((g) => g.rating !== null);
  const avgRating =
    gamesWithRating.length > 0
      ? gamesWithRating.reduce((sum, g) => sum + (g.rating || 0), 0) / gamesWithRating.length
      : 0;

  // Total playtime potential
  const totalMinutes = games.reduce((sum, g) => {
    const avg =
      g.minPlaytime && g.maxPlaytime
        ? (g.minPlaytime + g.maxPlaytime) / 2
        : g.minPlaytime || g.maxPlaytime || 60;
    return sum + avg;
  }, 0);

  // Find extremes
  const gamesWithYear = games.filter((g) => g.yearPublished !== null);
  const oldestGame = gamesWithYear.reduce<PickerGame | null>(
    (oldest, g) =>
      !oldest || (g.yearPublished && g.yearPublished < (oldest.yearPublished || Infinity))
        ? g
        : oldest,
    null
  );
  const newestGame = gamesWithYear.reduce<PickerGame | null>(
    (newest, g) =>
      !newest || (g.yearPublished && g.yearPublished > (newest.yearPublished || 0)) ? g : newest,
    null
  );

  const gamesWithPlaytime = games.filter((g) => g.minPlaytime || g.maxPlaytime);
  const shortestGame = gamesWithPlaytime.reduce<PickerGame | null>((shortest, g) => {
    const time = g.minPlaytime || g.maxPlaytime || Infinity;
    const shortestTime = shortest?.minPlaytime || shortest?.maxPlaytime || Infinity;
    return !shortest || time < shortestTime ? g : shortest;
  }, null);
  const longestGame = gamesWithPlaytime.reduce<PickerGame | null>((longest, g) => {
    const time = g.maxPlaytime || g.minPlaytime || 0;
    const longestTime = longest?.maxPlaytime || longest?.minPlaytime || 0;
    return !longest || time > longestTime ? g : longest;
  }, null);

  // Count categories and mechanics
  const categoryCount: Record<string, number> = {};
  const mechanicCount: Record<string, number> = {};

  games.forEach((g) => {
    g.categories.forEach((cat) => {
      categoryCount[cat] = (categoryCount[cat] || 0) + 1;
    });
    g.mechanics.forEach((mech) => {
      mechanicCount[mech] = (mechanicCount[mech] || 0) + 1;
    });
  });

  const topCategory = Object.entries(categoryCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const topMechanic = Object.entries(mechanicCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  const stats: ExperienceStats = {
    totalGames: games.length,
    avgRating: Math.round(avgRating * 10) / 10,
    totalPlaytimeHours: Math.round(totalMinutes / 60),
    oldestGame,
    newestGame,
    shortestGame,
    longestGame,
    topCategory,
    topMechanic,
    persona: detectPersona(categoryCount),
  };

  // Play history is private
  const picks = user ? await withLastPlayed(games) : games;

  return NextResponse.json({
    collectionName: settings.collectionName || "My",
    games: picks.map((game) => ({ ...game, owned: ownedIds.has(game.id) })),
    stats,
    topGames: games.slice(0, 12), // Top 12 for showcases
  });
}
