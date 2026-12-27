/**
 * What the smart list rules select. The list page, its count and anonymous
 * visibility all go through here, so they cannot disagree.
 */
import type { Game } from "@prisma/client";
import { cache } from "react";
import prisma from "./prisma";
import { chunk } from "./chunk";
import { homeGamesWhere } from "./games";
import { HttpError } from "./http-error";
import { playerFit } from "./picker";
import { playerCounts } from "./player-count";
import { getPlaySummaries, type PlaySummary } from "./play-summary";
import { readRule, usesPlays, type RuleType, type SmartRule } from "./smart-list-rules";

/** A game on the home page, with what the rules and previews read */
async function loadCandidates() {
  const where = await homeGamesWhere();
  if (!where) return [];
  const links = await prisma.collectionGame.findMany({
    where,
    select: {
      addedAt: true,
      acquisitionDate: true,
      game: {
        select: {
          id: true,
          name: true,
          minPlaytime: true,
          maxPlaytime: true,
          playerCountPoll: true,
          selectedThumbnail: true,
          thumbnail: true,
          image: true,
        },
      },
    },
  });
  return links
    .map(({ game, addedAt, acquisitionDate }) => ({ ...game, added: acquisitionDate ?? addedAt }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type Candidate = Awaited<ReturnType<typeof loadCandidates>>[number];

/** The same day `months` earlier, UTC; the month's last day if it has no such day */
export function monthsBefore(now: Date, months: number) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() - months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(now.getUTCDate(), lastDay)));
}

type Select = (games: Candidate[], value: number, plays: Map<string, PlaySummary>) => Candidate[];

// `games` come sorted by name, which the stable sorts keep for ties
const SELECT: Record<RuleType, Select> = {
  top_played: (games, limit, plays) =>
    games
      .filter((g) => plays.has(g.id))
      .sort((a, b) => plays.get(b.id)!.count - plays.get(a.id)!.count)
      .slice(0, limit),
  never_played: (games, _, plays) => games.filter((g) => !plays.has(g.id)),
  // Longest ago first; never played games are another rule
  not_played_recently: (games, months, plays) => {
    const cutoff = monthsBefore(new Date(), months).toISOString();
    return games
      .filter((g) => plays.has(g.id) && plays.get(g.id)!.lastPlayed < cutoff)
      .sort((a, b) => plays.get(a.id)!.lastPlayed.localeCompare(plays.get(b.id)!.lastPlayed));
  },
  recently_added: (games, limit) =>
    [...games].sort((a, b) => b.added.getTime() - a.added.getTime()).slice(0, limit),
  // As the home page's time filter: the longer time, unknown left out
  quick: (games, minutes) =>
    games.filter((g) => {
      const time = g.maxPlaytime || g.minPlaytime;
      return !!time && time <= minutes;
    }),
  best_at: (games, players) =>
    games.filter((g) => playerFit({ playerCounts: playerCounts(g.playerCountPoll) }, players) === 2),
};

/**
 * Selects the games of rules, loading the data once however many are asked
 * for. Make one per request.
 */
export function smartListResolver() {
  let games: Promise<Candidate[]> | undefined;
  let plays: Promise<Map<string, PlaySummary>> | undefined;
  return async (rule: SmartRule | null): Promise<Candidate[]> => {
    if (!rule) return [];
    const [candidates, summaries] = await Promise.all([
      (games ??= loadCandidates()),
      usesPlays(rule.type) ? (plays ??= getPlaySummaries()) : new Map<string, PlaySummary>(),
    ]);
    return SELECT[rule.type](candidates, rule.value, summaries);
  };
}

interface StoredRule {
  autoRuleType: string | null;
  autoRuleConfig: string | null;
}

export const storedRule = (list: StoredRule) => readRule(list.autoRuleType, list.autoRuleConfig);

/** One per page render: the sidebar and the page resolve the same lists */
export const requestSmartListResolver = cache(smartListResolver);

/** A smart list's games in full, in the rule's order */
export async function getSmartListGames(list: StoredRule): Promise<Game[]> {
  const ids = (await smartListResolver()(storedRule(list))).map((g) => g.id);
  const found = await Promise.all(
    chunk(ids).map((part) => prisma.game.findMany({ where: { id: { in: part } } }))
  );
  const byId = new Map(found.flat().map((game) => [game.id, game]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Single games can't be added to or removed from a smart list */
export function assertChosenByHand(list: { type: string }) {
  if (list.type === "automatic") throw new HttpError("A smart list chooses its own games", 400);
}
