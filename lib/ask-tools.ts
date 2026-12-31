/**
 * What "Ask" may look up. Only reading, and only what every signed-in person
 * sees in the app. Never hand out saved locations, share links or emails: what a
 * tool answers leaves the server.
 */
import prisma from "./prisma";
import type { ToolCall, ToolDefinition } from "./chat-provider";
import type { LookingAt } from "./chat-types";
import { getCollections, getCollectionWithGames } from "./collections";
import type { GameMarks } from "./game-marks";
import { getActiveGames, getGameById, getPreviouslyOwnedGames } from "./games";
import { toListGames, transformGame, type GameListData } from "./game-data";
import { sortGames, type SortKey } from "./list-view";
import { getOpenLoans } from "./loans";
import { OWNED } from "./ownership";
import { dayKey } from "./play-day";
import { getPlaySummaries } from "./play-summary";
import { formatPlayerCounts } from "./player-count";
import { getPlayerLabels } from "./player-labels";
import { getPlayerIdOfUser } from "./players";
import { listGamePlays, playsWhere, type PlayFilters } from "./plays";
import { ruleSentence } from "./smart-list-rules";
import { storedRule } from "./smart-lists";
import { getGameStats, getPlayerStats, getStats } from "./stats";
import { normalizeForSearch } from "./utils";

const MOST_GAMES = 40;
const MOST_PLAYS = 40;
const LONGEST_NOTE = 300;
const LONGEST_DESCRIPTION = 1500;
/** About 10,000 tokens. The limits above keep results below it */
const LONGEST_RESULT = 40_000;

export interface ToolContext {
  userId: string;
  marks: GameMarks;
}

type Input = Record<string, unknown>;

interface Tool {
  at: LookingAt;
  description: string;
  properties: Record<string, object>;
  run: (input: Input, context: ToolContext) => Promise<unknown>;
}

// ============================================================================
// Reading what the model asks for
// ============================================================================

const text = (description: string) => ({ type: ["string", "null"], description });
const number = (description: string) => ({ type: ["number", "null"], description });
const yes = (description: string) => ({ type: ["boolean", "null"], description });

const asText = (value: unknown) => (typeof value === "string" && value.trim()) || null;
const asNumber = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const asCount = (value: unknown, most: number) =>
  Math.min(most, Math.max(1, Math.trunc(asNumber(value) ?? most)));

/** Told to the model, which can then ask again */
class ToolError extends Error {}

/** The start of a UTC day, as the app counts days; `after` days later */
function asDay(value: unknown, after = 0): Date | undefined {
  const day = asText(value);
  if (!day) return undefined;
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(date.getTime()) || dayKey(date) !== day) {
    throw new ToolError(`"${day}" is not a day like 2026-01-31`);
  }
  return new Date(date.getTime() + after * 24 * 60 * 60 * 1000);
}

const shorten = (value: string | null | undefined, length: number) =>
  value && value.length > length ? `${value.slice(0, length)}…` : value;

// ============================================================================
// Games
// ============================================================================

const PREVIOUSLY_OWNED = "previously_owned";
const SORTS = ["name", "rating", "year", "lastPlayed", "plays", "added", "playtime", "weight"] as const satisfies SortKey[];

async function gamesOf(list: string | null): Promise<GameListData[]> {
  const load = async () => {
    if (!list) return getActiveGames();
    if (list === PREVIOUSLY_OWNED) return getPreviouslyOwnedGames();
    const found = await getCollectionWithGames(list);
    if (!found) throw new ToolError("There is no such list. get_lists has their ids");
    if (found.isPrimary) return getActiveGames();
    // The list pages leave out games without details yet; whoever asks should hear of them
    const bare = await prisma.collectionGame.findMany({
      where: { collectionId: list, ...OWNED, game: { lastScraped: null } },
      include: { game: true },
    });
    return [...found.games, ...bare.map(({ game }) => transformGame(game))];
  };
  const [games, plays, loans] = await Promise.all([load(), getPlaySummaries(), getOpenLoans()]);
  return toListGames(games, plays, loans);
}

const minutes = (game: { minPlaytime: number | null; maxPlaytime: number | null }) =>
  game.maxPlaytime || game.minPlaytime || null;

const span = (from: number | null, to: number | null) =>
  !from && !to ? null : from && to && from !== to ? `${from}-${to}` : String(to || from);

const counts = (values?: string[]) => (values?.length ? formatPlayerCounts(values) : null);

const gameRow = (game: GameListData) => ({
  id: game.id,
  name: game.name,
  year: game.yearPublished,
  expansion: game.isExpansion || null,
  players: span(game.minPlayers, game.maxPlayers),
  best_with: counts(game.playerCounts?.best),
  minutes: span(game.minPlaytime, game.maxPlaytime),
  age: game.minAge,
  complexity: game.weight && Math.round(game.weight * 10) / 10,
  rating: game.rating && Math.round(game.rating * 10) / 10,
  mechanics: game.mechanics.slice(0, 6),
  plays: game.playCount,
  last_played: game.lastPlayed && dayKey(game.lastPlayed),
  lent_to: game.lentTo,
  previously_owned: game.previouslyOwned,
});

/** "5+" is five and more */
const covers = (values: string[], players: number) =>
  values.some((value) => (value.endsWith("+") ? players >= parseInt(value, 10) : Number(value) === players));

const findGames: Tool = {
  at: "games",
  description:
    "Search the games of the collection, or of one list. Filters add up; null leaves one out. Games without the data a filter needs are only counted, in missing_data.",
  properties: {
    words: text("Every word must be in the name, a category, a mechanic or a designer. BoardGameGeek's English terms"),
    list: text(`Leave null for all games owned. A list's id from get_lists, or "${PREVIOUSLY_OWNED}"`),
    players: number("Can be played with exactly this many"),
    best_with: number("Best with this many, in BoardGameGeek's poll"),
    min_minutes: number("Takes at least this long"),
    max_minutes: number("Takes at most this long"),
    min_complexity: number("1 (light) to 5 (heavy)"),
    max_complexity: number("1 (light) to 5 (heavy)"),
    youngest_age: number("Fit for a player of this age"),
    never_played: yes("Only games never played here"),
    not_played_since: text("Only games not played on or after this day, never played ones too: 2026-01-31"),
    lent: yes("true: only lent out ones. false: only those at home"),
    expansions: yes("true: only expansions. false: only base games. null: both"),
    sort: { type: ["string", "null"], enum: [...SORTS, null], description: "Default: name" },
    descending: yes("Most, best or latest first"),
    limit: number(`At most ${MOST_GAMES}`),
  },
  async run(input, { marks }) {
    const games = await gamesOf(asText(input.list));
    const words = normalizeForSearch(asText(input.words) ?? "").split(/\s+/).filter(Boolean);
    const players = asNumber(input.players);
    const best = asNumber(input.best_with);
    const [minMinutes, maxMinutes] = [asNumber(input.min_minutes), asNumber(input.max_minutes)];
    const [minWeight, maxWeight] = [asNumber(input.min_complexity), asNumber(input.max_complexity)];
    const age = asNumber(input.youngest_age);
    const since = asDay(input.not_played_since);

    let missing = 0;
    const matches = games.filter((game) => {
      const haystack = normalizeForSearch(
        [game.name, ...game.categories, ...game.mechanics, ...game.designers].join(" ")
      );
      if (!words.every((word) => haystack.includes(word))) return false;
      if (input.never_played === true && game.playCount) return false;
      if (since && game.lastPlayed && new Date(game.lastPlayed) >= since) return false;
      if (typeof input.lent === "boolean" && input.lent !== !!game.lentTo) return false;
      if (typeof input.expansions === "boolean" && input.expansions !== game.isExpansion) return false;

      // BoardGameGeek says 0 for what it does not know. Null here: cannot tell
      const { minPlayers, maxPlayers, weight, minAge } = game;
      const time = minutes(game);
      const checks = [
        players !== null && (minPlayers && maxPlayers ? minPlayers <= players && players <= maxPlayers : null),
        best !== null && (game.playerCounts ? covers(game.playerCounts.best, best) : null),
        minMinutes !== null && (time && time >= minMinutes),
        maxMinutes !== null && (time && time <= maxMinutes),
        minWeight !== null && (weight && weight >= minWeight),
        maxWeight !== null && (weight && weight <= maxWeight),
        age !== null && (minAge && minAge <= age),
      ];
      const asked = [players, best, minMinutes, maxMinutes, minWeight, maxWeight, age].map((value) => value !== null);
      const results = checks.filter((_, i) => asked[i]);
      if (results.includes(false)) return false;
      if (results.every((result) => result === true)) return true;
      missing++;
      return false;
    });
    const sort = SORTS.find((key) => key === input.sort) ?? "name";
    const shown = sortGames(matches, sort, input.descending === true ? "desc" : "asc").slice(
      0,
      asCount(input.limit, MOST_GAMES)
    );
    shown.forEach((game) => marks.add(game.id, game.name));
    return { total: matches.length, missing_data: missing, games: shown.map(gameRow) };
  },
};

const getGame: Tool = {
  at: "games",
  description: "Everything about one game: details, lists, expansions, plays, who won, its notes and loan.",
  properties: { id: { type: "string", description: "The game's id" } },
  async run(input, { marks }) {
    const id = asText(input.id) ?? "";
    const game = await getGameById(id);
    if (!game) throw new ToolError("There is no such game. find_games has their ids");
    const [plays, loans, stats, link, wishlists] = await Promise.all([
      getPlaySummaries(),
      getOpenLoans(),
      getGameStats(id),
      prisma.collectionGame.findFirst({
        where: { gameId: id, collection: { isPrimary: true } },
        select: { notes: true, acquisitionDate: true, removedAt: true },
      }),
      prisma.collection.findMany({
        where: { isWishlist: true, games: { some: { gameId: id, ...OWNED } } },
        select: { id: true, name: true },
      }),
    ]);
    const [row] = toListGames([game], plays, loans);
    const related = (games: typeof game.expansions) =>
      games.map(({ id, name, inCollection }) => {
        marks.add(id, name);
        return { id, name, in_collection: inCollection };
      });
    marks.add(id, game.name);
    const loan = loans.get(id);
    return {
      ...gameRow(row),
      recommended_with: counts(game.playerCounts?.recommended),
      mechanics: game.mechanics,
      categories: game.categories,
      designers: game.designers,
      description: shorten(game.description, LONGEST_DESCRIPTION),
      owned: !!link && !link.removedAt,
      previously_owned: !!link?.removedAt || null,
      acquired: link?.acquisitionDate && dayKey(link.acquisitionDate),
      notes: shorten(link?.notes, LONGEST_NOTE),
      loan: loan && { to: loan.to, since: loan.lentAt, note: shorten(loan.note, LONGEST_NOTE) },
      lists: game.collections
        ?.filter((list) => !list.isPrimary && !wishlists.some(({ id }) => id === list.id))
        .map(({ name }) => name),
      on_wishlists: wishlists.map(({ name }) => name),
      expands: related(game.expandsGames),
      requires: related(game.requiredGames),
      // Those here first: a popular game has hundreds
      expansions: related([...game.expansions].sort((a, b) => +b.inCollection - +a.inCollection).slice(0, 30)),
      // Results are known for the main game of a play only
      results_without_plays_as_expansion: stats.plays !== (row.playCount ?? 0) || null,
      wins: stats.winners.map(({ name, count }) => ({ player: name, wins: count })),
      wins_of_guests: stats.guestWins,
      played_together: { won: stats.coopWon, lost: stats.coopLost },
    };
  },
};

const getLists: Tool = {
  at: "lists",
  description: "The lists of games people made, wishlists too, with the id find_games takes.",
  properties: {},
  async run() {
    const lists = await getCollections();
    return lists.map((list) => {
      const rule = list.type === "automatic" ? storedRule({ autoRuleType: list.autoRuleType ?? null, autoRuleConfig: list.autoRuleConfig ?? null }) : null;
      return {
        id: list.id,
        name: list.name,
        kind: list.isPrimary ? "all games owned" : list.isWishlist ? "wishlist, not owned" : rule ? "by rule" : "by hand",
        rule: rule && ruleSentence(rule),
        description: shorten(list.description, LONGEST_NOTE),
        games: list.gameCount,
      };
    });
  },
};

// ============================================================================
// Plays and people
// ============================================================================

const findPlays: Tool = {
  at: "plays",
  description: "Logged plays, newest first: day, game, people, scores and winners. total counts all that match.",
  properties: {
    game: text("A game's id. Plays that used it as an expansion count too"),
    player: text("The id of someone who took part, from get_players"),
    from: text("First day, 2026-01-31"),
    to: text("Last day, 2026-01-31"),
    limit: number(`At most ${MOST_PLAYS}. 1 when only the total matters`),
  },
  async run(input, { marks }) {
    const gameId = asText(input.game) ?? undefined;
    const playerId = asText(input.player) ?? undefined;
    // Not "no plays" for an id that is a mistake
    if (gameId && !(await prisma.game.count({ where: { id: gameId } }))) {
      throw new ToolError("There is no such game. find_games has their ids");
    }
    if (playerId && !(await prisma.player.count({ where: { id: playerId } }))) {
      throw new ToolError("There is no such person. get_players has their ids");
    }
    const filters: PlayFilters = {
      gameId,
      orAsExpansion: true,
      playerId,
      from: asDay(input.from),
      before: asDay(input.to, 1),
    };
    const [total, plays] = await Promise.all([
      prisma.gamePlay.count({ where: playsWhere(filters) }),
      listGamePlays({ ...filters, limit: asCount(input.limit, MOST_PLAYS) }),
    ]);
    return {
      total,
      plays: plays.map((play) => {
        if (play.game) marks.add(play.game.id, play.game.name);
        return {
          day: dayKey(play.playedAt),
          game: play.game && { id: play.game.id, name: play.game.name },
          expansions: play.expansionsUsed.map(({ name }) => name),
          minutes: play.duration,
          result: play.outcome ?? "competitive",
          players: play.players.map((player) => ({
            name: player.label ?? player.name,
            guest: !player.playerId || null,
            won: player.isWinner || null,
            score: player.score,
            team: player.team,
          })),
          notes: shorten(play.notes, LONGEST_NOTE),
        };
      }),
    };
  },
};

const statistics: Tool = {
  at: "statistics",
  description:
    "Totals of one year or of all time: plays, games played most, how often each person played and won, plays by month. Guests are not ranked.",
  properties: { year: number("null: all time") },
  async run(input, { marks }) {
    const year = asNumber(input.year);
    const stats = await getStats(year ?? "all");
    if (year && !stats.years.includes(year)) return { year, plays: 0, years_with_plays: stats.years };
    const { recap } = stats;
    if (!recap) return { plays: 0 };
    recap.mostPlayed.forEach((game) => marks.add(game.id, game.name));
    return {
      year: recap.year,
      years_with_plays: stats.years,
      plays: recap.plays,
      different_games: recap.games,
      games_played_for_the_first_time: year ? recap.newGames : null,
      days_with_plays: recap.days,
      most_played: recap.mostPlayed.map(({ id, name, count }) => ({ id, name, plays: count })),
      people: recap.players.slice(0, 30).map(({ id, name, plays, decided, wins }) => ({
        id,
        name,
        plays,
        plays_with_a_result: decided,
        wins,
      })),
      [year ? "plays_by_month_from_january" : `plays_by_year_from_${recap.firstYear}`]: recap.timeline,
      h_index_of_all_time: stats.hIndex,
      base_games_never_played: stats.neverPlayed.length,
    };
  },
};

const players: Tool = {
  at: "players",
  description:
    "The people who play here, with their ids; `you` is the one asking. With an id: that person's favourites, wins and who they play with.",
  properties: { id: text("A person's id; null for everyone") },
  async run(input, { userId, marks }) {
    const id = asText(input.id);
    const you = await getPlayerIdOfUser(userId);
    if (!id) {
      const labels = await getPlayerLabels();
      return [...labels].map(([id, name]) => ({ id, name, you: id === you || null }));
    }
    const stats = await getPlayerStats(id);
    if (!stats) throw new ToolError("There is no such person. Ask with id null for everyone");
    stats.favouriteGames.forEach((game) => marks.add(game.id, game.name));
    return {
      id,
      name: stats.name,
      you: id === you || null,
      plays: stats.plays,
      plays_with_a_result: stats.decided,
      wins: stats.wins,
      last_played: stats.lastPlayed && dayKey(stats.lastPlayed),
      most_played: stats.favouriteGames.map(({ id, name, count, wins }) => ({ id, name, plays: count, wins })),
      plays_with: stats.partners.map(({ id, name, count }) => ({ id, name, plays: count })),
    };
  },
};

// ============================================================================

const TOOLS: Record<string, Tool> = {
  find_games: findGames,
  get_game: getGame,
  get_lists: getLists,
  find_plays: findPlays,
  get_statistics: statistics,
  get_players: players,
};

export const ASK_TOOLS: ToolDefinition[] = Object.entries(TOOLS).map(([name, { description, properties }]) => ({
  name,
  description,
  parameters: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
}));

export const lookingAt = (call: ToolCall): LookingAt | null =>
  Object.hasOwn(TOOLS, call.name) ? TOOLS[call.name].at : null;

/** Without what is empty: each word costs */
const toJson = (value: unknown) =>
  JSON.stringify(value, (_, inner) =>
    inner === null || (Array.isArray(inner) && !inner.length) ? undefined : inner
  );

/** Answers JSON for the model. A mistake of its own is an answer too */
export async function runTool(call: ToolCall, context: ToolContext): Promise<string> {
  if (!Object.hasOwn(TOOLS, call.name)) return toJson({ error: "There is no such tool" });
  let input: unknown;
  try {
    input = JSON.parse(call.arguments || "{}");
  } catch {
    input = null;
  }
  if (typeof input !== "object" || !input) return toJson({ error: "The arguments are not a JSON object" });
  try {
    const result = toJson(await TOOLS[call.name].run(input as Input, context));
    return result.length > LONGEST_RESULT ? toJson({ error: "Too much at once: ask for less" }) : result;
  } catch (error) {
    if (error instanceof ToolError) return toJson({ error: error.message });
    throw error;
  }
}
