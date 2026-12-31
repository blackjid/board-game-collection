/** What the answers of "Ask" show of the games they name */
import prisma from "./prisma";
import type { AnswerGames } from "./chat-types";
import { getDisplayImage, transformGame } from "./game-data";
import { splitMarks } from "./game-marks";
import { getPlaySummaries } from "./play-summary";

/** The ids of the games marked in these texts */
export const markedIds = (...texts: string[]) => [
  ...new Set(texts.flatMap(splitMarks).flatMap((part) => (typeof part === "string" || part.id.includes(":") ? [] : [part.id]))),
];

/** A game deleted since is left out */
export async function getAnswerGames(ids: string[]): Promise<AnswerGames> {
  if (!ids.length) return {};
  const [rows, plays] = await Promise.all([
    prisma.game.findMany({ where: { id: { in: ids } } }),
    getPlaySummaries(ids),
  ]);
  return Object.fromEntries(
    rows.map(transformGame).map((game) => [
      game.id,
      {
        image: getDisplayImage(game),
        minPlayers: game.minPlayers,
        maxPlayers: game.maxPlayers,
        playerCounts: game.playerCounts,
        minPlaytime: game.minPlaytime,
        maxPlaytime: game.maxPlaytime,
        rating: game.rating,
        lastPlayed: plays.get(game.id)?.lastPlayed ?? null,
      },
    ])
  );
}
