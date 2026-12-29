/**
 * Exports of the play log and the collection, as CSV and JSON.
 *
 * Only for signed-in users, who see every list, play and player in the app (see
 * lib/visibility.ts), so nothing is filtered here. What the app does not show
 * them stays out: share tokens, emails and saved location coordinates.
 *
 * The JSON shapes below are a contract: adding a field is fine, but renaming or
 * removing one needs a higher EXPORT_VERSION.
 */
import prisma from "./prisma";
import { chunk } from "./chunk";
import { toCsv, type CsvSeparator } from "./csv";
import { getOpenLoans } from "./loans";
import { OWNED } from "./ownership";
import { getPlayerLabels } from "./player-labels";

export const EXPORT_VERSION = 1;

export interface ExportedPlay {
  id: string;
  /** ISO 8601 instant; the CSV has its UTC date (see lib/stats.ts) */
  playedAt: string;
  game: { bggId: string; name: string };
  /** null = competitive, "coop_won", "coop_lost" or "team" */
  outcome: string | null;
  players: { name: string; isWinner: boolean; isGuest: boolean; score: number | null; team: string | null }[];
  location: string | null;
  durationMinutes: number | null;
  notes: string | null;
  expansions: { bggId: string; name: string }[];
}

export interface ExportedGame {
  bggId: string;
  name: string;
  yearPublished: number | null;
  isExpansion: boolean;
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  /** BGG complexity, 1 to 5 */
  weight: number | null;
  /** BGG average rating */
  rating: number | null;
  /** Lists that have the game now. Automatic lists are computed, not listed. */
  lists: string[];
  /** These three are the game's record in the primary collection */
  previouslyOwned: boolean;
  /** Calendar day, YYYY-MM-DD */
  acquisitionDate: string | null;
  notes: string | null;
  /** Who has it now; null when it is home */
  lentTo: string | null;
  /** Calendar day, YYYY-MM-DD */
  lentAt: string | null;
}

/** Every play, oldest first */
export async function getExportPlays(): Promise<ExportedPlay[]> {
  // In chunks: with the players ordered, Prisma cannot split a long id list
  // itself and SQLite refuses the query
  const ids = await prisma.gamePlay.findMany({
    orderBy: [{ playedAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const plays = [];
  for (const batch of chunk(ids.map((play) => play.id))) {
    plays.push(
      ...(await prisma.gamePlay.findMany({
        where: { id: { in: batch } },
        orderBy: [{ playedAt: "asc" }, { id: "asc" }],
        include: {
          game: { select: { name: true } },
          savedLocation: { select: { name: true } },
          players: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
          expansionsUsed: { include: { game: { select: { name: true } } } },
        },
      }))
    );
  }
  const labels = await getPlayerLabels();

  return plays.map((play) => ({
    id: play.id,
    playedAt: play.playedAt.toISOString(),
    game: { bggId: play.gameId, name: play.game.name },
    outcome: play.outcome,
    players: play.players.map((p) => ({
      // The linked player's current name, told apart from namesakes
      name: (p.playerId && labels.get(p.playerId)) || p.name,
      isWinner: p.isWinner,
      isGuest: !p.playerId,
      score: p.score,
      team: p.team,
    })),
    location: play.location || play.savedLocation?.name || null,
    durationMinutes: play.duration,
    notes: play.notes,
    expansions: play.expansionsUsed
      .map((e) => ({ bggId: e.gameId, name: e.game.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/** Every game in at least one list, or previously owned, by name */
export async function getExportGames(): Promise<ExportedGame[]> {
  const games = await prisma.game.findMany({
    where: { collections: { some: {} } },
    orderBy: { id: "asc" },
    select: {
      id: true,
      name: true,
      yearPublished: true,
      isExpansion: true,
      minPlayers: true,
      maxPlayers: true,
      minPlaytime: true,
      maxPlaytime: true,
      weight: true,
      rating: true,
      collections: {
        select: {
          removedAt: true,
          acquisitionDate: true,
          notes: true,
          collection: { select: { name: true, isPrimary: true } },
        },
      },
    },
  });

  const loans = await getOpenLoans();

  // In JS: SQLite would put "Árbol" after "Zoo"
  games.sort((a, b) => a.name.localeCompare(b.name));

  return games.map((game) => {
    const record = game.collections.find((c) => c.collection.isPrimary);
    return {
      bggId: game.id,
      name: game.name,
      yearPublished: game.yearPublished,
      isExpansion: game.isExpansion,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      minPlaytime: game.minPlaytime,
      maxPlaytime: game.maxPlaytime,
      weight: game.weight,
      rating: game.rating,
      // A link with removedAt is history, not membership (see OWNED)
      lists: game.collections
        .filter((c) => c.removedAt === OWNED.removedAt)
        .map((c) => c.collection.name)
        .sort((a, b) => a.localeCompare(b)),
      previouslyOwned: !!record?.removedAt,
      acquisitionDate: record?.acquisitionDate?.toISOString().slice(0, 10) ?? null,
      notes: record?.notes ?? null,
      lentTo: loans.get(game.id)?.to ?? null,
      lentAt: loans.get(game.id)?.lentAt ?? null,
    };
  });
}

/** Several names in one CSV cell */
const joined = (names: string[]) => names.join("; ");

export function playsCsv(plays: ExportedPlay[], separator?: CsvSeparator): string {
  return toCsv(
    ["date", "game", "bgg_id", "players", "winners", "guests", "location", "duration_minutes", "notes", "expansions", "result", "scores", "teams"],
    plays.map((play) => [
      play.playedAt.slice(0, 10),
      play.game.name,
      play.game.bggId,
      joined(play.players.map((p) => p.name)),
      joined(play.players.filter((p) => p.isWinner).map((p) => p.name)),
      joined(play.players.filter((p) => p.isGuest).map((p) => p.name)),
      play.location,
      play.durationMinutes,
      play.notes,
      joined(play.expansions.map((e) => e.name)),
      play.outcome,
      joined(play.players.flatMap((p) => (p.score === null ? [] : [`${p.name}: ${p.score}`]))),
      joined(play.players.flatMap((p) => (p.team === null ? [] : [`${p.name}: ${p.team}`]))),
    ]),
    separator
  );
}

export function collectionCsv(games: ExportedGame[], separator?: CsvSeparator): string {
  return toCsv(
    ["bgg_id", "name", "year", "is_expansion", "min_players", "max_players", "min_playtime", "max_playtime", "weight", "rating", "lists", "previously_owned", "acquisition_date", "notes", "lent_to", "lent_at"],
    games.map((g) => [
      g.bggId,
      g.name,
      g.yearPublished,
      g.isExpansion,
      g.minPlayers,
      g.maxPlayers,
      g.minPlaytime,
      g.maxPlaytime,
      g.weight,
      g.rating,
      joined(g.lists),
      g.previouslyOwned,
      g.acquisitionDate,
      g.notes,
      g.lentTo,
      g.lentAt,
    ]),
    separator
  );
}
