// The game picker's data and filtering, shared by every picker screen.

export interface PickGame {
  id: string;
  name: string;
  yearPublished: number | null;
  image: string | null;
  description: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  rating: number | null;
  minAge: number | null;
  isExpansion: boolean;
  categories: string[];
  mechanics: string[];
  /** False for a game only other lists have; a list's own picker leaves it out */
  owned?: boolean;
}

export const TIME_RANGES = {
  quick: { min: 0, max: 30, label: "Quick", sublabel: "Under 30 min" },
  medium: { min: 30, max: 60, label: "Medium", sublabel: "30 to 60 min" },
  long: { min: 60, max: 120, label: "Long", sublabel: "1 to 2 hours" },
  epic: { min: 120, max: 999, label: "Epic", sublabel: "2+ hours" },
};

export type TimeRange = keyof typeof TIME_RANGES;

export interface Filters {
  players: number | null;
  kidsPlaying: boolean | null;
  time: TimeRange | null;
  categories: string[];
  includeExpansions: boolean;
}

export const NO_FILTERS: Filters = {
  players: null,
  kidsPlaying: null,
  time: null,
  categories: [],
  includeExpansions: false,
};

/** The last player option means "this many or more" */
export const MANY_PLAYERS = 7;
export const PLAYER_OPTIONS = [1, 2, 3, 4, 5, 6, MANY_PLAYERS];

export const playersLabel = (players: number) =>
  players === MANY_PLAYERS ? `${players}+` : String(players);

export function filterGames<G extends PickGame>(games: G[], filters: Filters): G[] {
  const { players, kidsPlaying, time, categories, includeExpansions } = filters;
  return games.filter((game) => {
    if (players !== null) {
      // "7+" only needs the game to reach 7; a minimum above 7 is fine
      if (players > (game.maxPlayers || 99)) return false;
      if (players !== MANY_PLAYERS && players < (game.minPlayers || 1)) return false;
    }
    if (kidsPlaying === true && (game.minAge || 0) > 10) return false;
    if (time !== null) {
      const { min, max } = TIME_RANGES[time];
      const gameTime = game.maxPlaytime || game.minPlaytime || 60;
      if (gameTime < min || gameTime > max) return false;
    }
    if (categories.length > 0) {
      const own = game.categories.map((c) => c.toLowerCase());
      if (!categories.some((cat) => own.some((c) => c.includes(cat.toLowerCase())))) return false;
    }
    return includeExpansions || !game.isExpansion;
  });
}

export function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/** Fisher-Yates */
export function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
