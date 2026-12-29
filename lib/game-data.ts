/**
 * Game shapes and pure helpers. Safe to import from client components: no
 * database code may be imported here (see lib/client-bundle.test.ts).
 */

import type { Game } from "@prisma/client";
import { playerCounts, type PlayerCounts } from "./player-count";
import { parseJsonArray } from "./json-array";

// Game info for relationship references (base games, expansions, requirements)
export interface GameRelationshipRef {
  id: string;
  name: string;
  thumbnail: string | null;
  inCollection: boolean; // True if this game is in any collection
}

export interface GameData {
  id: string;
  name: string;
  yearPublished: number | null;
  image: string | null;
  thumbnail: string | null;
  selectedThumbnail: string | null;
  description: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  /** From BGG's community poll; null until scraped, or without votes */
  playerCounts: PlayerCounts | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  rating: number | null;
  minAge: number | null;
  categories: string[];
  mechanics: string[];
  isExpansion: boolean;
  availableImages: string[];
  componentImages: string[];
  lastScraped: string | null;
  // Extended BGG statistics
  numRatings: number | null;
  bggRank: number | null;
  weight: number | null; // Complexity (1-5 scale)
  designers: string[];
  // Collections this game belongs to
  collections?: { id: string; name: string; type: string; isPrimary?: boolean }[];
  // Game relationships (many-to-many)
  expandsGames: GameRelationshipRef[];    // Base games this expansion works with
  requiredGames: GameRelationshipRef[];   // Games required to play this
  expansions: GameRelationshipRef[];      // Expansions for this base game
  requiredBy: GameRelationshipRef[];      // Games that require this
  // List-specific fields (only present when viewing a list)
  contributorId?: string | null;
  contributor?: { id: string; displayName: string } | null;
  isInPrimaryCollection?: boolean;
  /** When it joined the collection being listed (not on automatic lists) */
  addedAt?: string;
  /** Left the primary collection. Only sent to signed-in viewers */
  previouslyOwned?: boolean;
  /** Who has it, while it is lent out. Only sent to signed-in viewers */
  lentTo?: string;
}

/** In the collection now, as far as the page listing it knows */
export const isOwned = (game: Pick<GameData, "collections" | "previouslyOwned">) =>
  !!game.collections?.length && !game.previouslyOwned;

export function parseGameArrays(
  game: Pick<Game, "categories" | "mechanics" | "availableImages" | "componentImages">
) {
  return {
    categories: parseJsonArray(game.categories),
    mechanics: parseJsonArray(game.mechanics),
    availableImages: parseJsonArray(game.availableImages),
    componentImages: parseJsonArray(game.componentImages),
  };
}

export function transformGame(game: Game): GameData {
  return {
    id: game.id,
    name: game.name,
    yearPublished: game.yearPublished,
    image: game.image,
    thumbnail: game.thumbnail,
    selectedThumbnail: game.selectedThumbnail,
    description: game.description,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    playerCounts: playerCounts(game.playerCountPoll),
    minPlaytime: game.minPlaytime,
    maxPlaytime: game.maxPlaytime,
    rating: game.rating,
    minAge: game.minAge,
    isExpansion: game.isExpansion,
    ...parseGameArrays(game),
    lastScraped: game.lastScraped?.toISOString() ?? null,
    // Extended BGG statistics
    numRatings: game.numRatings,
    bggRank: game.bggRank,
    weight: game.weight,
    designers: parseJsonArray(game.designers),
    // Relationships are populated separately when needed
    expandsGames: [],
    requiredGames: [],
    expansions: [],
    requiredBy: [],
  };
}

// ============================================================================
// List shape (home and list pages)
// ============================================================================

/**
 * What the home and list pages send to the browser. No descriptions or image
 * arrays: they are most of the page weight and no list view shows them.
 */
export type GameListData = Pick<
  GameData,
  | "id"
  | "name"
  | "yearPublished"
  | "image"
  | "thumbnail"
  | "selectedThumbnail"
  | "minPlayers"
  | "maxPlayers"
  | "playerCounts"
  | "minPlaytime"
  | "maxPlaytime"
  | "rating"
  | "minAge"
  | "weight"
  | "bggRank"
  | "isExpansion"
  | "lastScraped"
  | "categories"
  | "mechanics"
  | "designers"
  | "collections"
  | "contributorId"
  | "contributor"
  | "isInPrimaryCollection"
  | "addedAt"
  | "previouslyOwned"
  | "lentTo"
> & {
  /** Play data: only present for signed-in viewers */
  playCount?: number;
  lastPlayed?: string | null;
  expandsGames: Pick<GameRelationshipRef, "id" | "name" | "inCollection">[];
};

export function toListGames(
  games: GameData[],
  /** Play data by game id; null for viewers who may not see it */
  plays: Map<string, { count: number; lastPlayed: string }> | null = null,
  /** Open loans by game id, for the same viewers */
  loans: Map<string, { to: string }> | null = null
): GameListData[] {
  if (!plays) return games.map(toListGame);
  return games.map((game) => ({
    ...toListGame(game),
    playCount: plays.get(game.id)?.count ?? 0,
    lastPlayed: plays.get(game.id)?.lastPlayed ?? null,
    ...(loans?.has(game.id) && { lentTo: loans.get(game.id)!.to }),
  }));
}

export function toListGame(game: GameData): GameListData {
  return {
    id: game.id,
    name: game.name,
    yearPublished: game.yearPublished,
    image: game.image,
    thumbnail: game.thumbnail,
    selectedThumbnail: game.selectedThumbnail,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    playerCounts: game.playerCounts,
    minPlaytime: game.minPlaytime,
    maxPlaytime: game.maxPlaytime,
    rating: game.rating,
    minAge: game.minAge,
    weight: game.weight,
    bggRank: game.bggRank,
    isExpansion: game.isExpansion,
    lastScraped: game.lastScraped,
    categories: game.categories,
    mechanics: game.mechanics,
    designers: game.designers,
    collections: game.collections,
    expandsGames: game.expandsGames.map(({ id, name, inCollection }) => ({ id, name, inCollection })),
    // Absent stays absent: redacted contributors must not come back as keys
    ...(game.contributorId !== undefined && { contributorId: game.contributorId }),
    ...(game.contributor !== undefined && { contributor: game.contributor }),
    ...(game.isInPrimaryCollection !== undefined && {
      isInPrimaryCollection: game.isInPrimaryCollection,
    }),
    ...(game.addedAt !== undefined && { addedAt: game.addedAt }),
    ...(game.previouslyOwned && { previouslyOwned: true }),
  };
}

export function toSessionGame(game: GameData) {
  return {
    id: game.id,
    name: game.name,
    yearPublished: game.yearPublished,
    image: getDisplayImage(game),
    description: game.description,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    minPlaytime: game.minPlaytime,
    maxPlaytime: game.maxPlaytime,
    rating: game.rating,
    minAge: game.minAge,
    isExpansion: game.isExpansion,
    categories: game.categories,
    mechanics: game.mechanics,
    weight: game.weight,
    playerCounts: game.playerCounts,
  };
}

export function toPickerGame(game: GameData) {
  return {
    ...toSessionGame(game),
    thumbnail: game.thumbnail,
    selectedThumbnail: game.selectedThumbnail,
    componentImages: game.componentImages,
    availableImages: game.availableImages,
  };
}

export type PickerGame = ReturnType<typeof toPickerGame>;

// Helper to get the display image (selectedThumbnail or fallback to image)
export function getDisplayImage(
  game: Pick<GameListData, "selectedThumbnail" | "image" | "thumbnail">
): string | null {
  return game.selectedThumbnail || game.image || game.thumbnail;
}

/** "30–45" (minutes), "30" when both ends are alike; null when unknown */
export function playtimeRange({
  minPlaytime: min,
  maxPlaytime: max,
}: Pick<GameData, "minPlaytime" | "maxPlaytime">): string | null {
  if (min && max && min !== max) return `${min}–${max}`;
  return `${min || max || ""}` || null;
}

/** An expansion none of whose base games are in any collection */
export function missingBase(game: GameListData): boolean {
  return (
    game.isExpansion && game.expandsGames.length > 0 && !game.expandsGames.some((g) => g.inCollection)
  );
}

// ============================================================================
// Game Grouping (for grouped expansion view)
// ============================================================================

/**
 * Represents a game group for the grouped view
 * - Base games have their expansions nested
 * - Standalone games (no base game, no expansions) are shown individually
 * - Orphaned expansions (base game not in collection) are grouped separately
 */
export interface GameGroup<G extends GameListData = GameData> {
  baseGame: G;
  expansions: G[];
  isOrphanedExpansion: boolean; // True if this is an expansion without its base game in collection
  missingRequirements: string[]; // Names of required games not in collection
}

/**
 * Groups games by their base game for the grouped view
 * With many-to-many relationships, an expansion may appear under MULTIPLE base games.
 * `collection` is everything listed, when `games` is a filtered part of it: an
 * expansion whose base is merely filtered out is not reported as missing it.
 * Returns an array of GameGroups sorted by base game name.
 */
export function groupGamesByBaseGame<
  G extends GameListData & { requiredGames?: GameRelationshipRef[] },
>(games: G[], collection: G[] = games): GameGroup<G>[] {
  const baseGames: G[] = [];
  const expansions: G[] = [];

  // First pass: categorize games
  for (const game of games) {
    if (game.isExpansion) {
      expansions.push(game);
    } else {
      baseGames.push(game);
    }
  }

  const ownedBaseIds = new Set(collection.filter((g) => !g.isExpansion).map((g) => g.id));
  const loneExpansions: G[] = [];

  // Build a map of base game ID -> expansions that work with it
  // Note: we only group expansions under actual BASE GAMES (non-expansions),
  // not under other expansions. This keeps the view flat without deep nesting.
  const baseGameExpansionsMap = new Map<string, G[]>();
  const orphanedExpansions: G[] = [];

  // Create a set of base game IDs for efficient lookup
  const baseGameIds = new Set(baseGames.map((g) => g.id));

  for (const expansion of expansions) {
    // Find which BASE GAMES (not expansions) this expansion works with that are in the collection
    const baseGamesInCollection = expansion.expandsGames.filter(
      (g) => baseGameIds.has(g.id)
    );

    if (baseGamesInCollection.length > 0) {
      // Group with ALL matching base games in collection
      for (const baseGameRef of baseGamesInCollection) {
        if (!baseGameExpansionsMap.has(baseGameRef.id)) {
          baseGameExpansionsMap.set(baseGameRef.id, []);
        }
        baseGameExpansionsMap.get(baseGameRef.id)!.push(expansion);
      }
    } else if (expansion.expandsGames.some((g) => ownedBaseIds.has(g.id))) {
      loneExpansions.push(expansion);
    } else {
      // No base game in collection - orphaned expansion
      orphanedExpansions.push(expansion);
    }
  }

  // Build the result groups
  const groups: GameGroup<G>[] = [];

  // Add base games with their expansions
  for (const lone of loneExpansions) {
    groups.push({
      baseGame: lone,
      expansions: [],
      isOrphanedExpansion: false,
      missingRequirements: [],
    });
  }

  for (const baseGame of baseGames) {
    const gameExpansions = baseGameExpansionsMap.get(baseGame.id) || [];
    groups.push({
      baseGame,
      expansions: gameExpansions.sort((a, b) => a.name.localeCompare(b.name)),
      isOrphanedExpansion: false,
      missingRequirements: [],
    });
  }

  // Add orphaned expansions as their own groups (flat, no nesting under other expansions)
  for (const orphan of orphanedExpansions) {
    // Calculate missing requirements for orphaned expansions
    const missingRequirements = [
      ...orphan.expandsGames.filter((g) => !g.inCollection).map((g) => g.name),
      ...(orphan.requiredGames ?? []).filter((g) => !g.inCollection).map((g) => g.name),
    ];

    groups.push({
      baseGame: orphan,
      expansions: [],
      isOrphanedExpansion: true,
      missingRequirements,
    });
  }

  // Sort by base game name
  groups.sort((a, b) => a.baseGame.name.localeCompare(b.baseGame.name));

  return groups;
}

/**
 * Gets the count of expansions in collection for a base game
 */
export function getExpansionCount(groups: GameGroup<GameListData>[], baseGameId: string): number {
  const group = groups.find(g => g.baseGame.id === baseGameId);
  return group?.expansions.length || 0;
}
