"use client";

import { useEffect, useState } from "react";
import { Heart, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GameThumbnail, GameThumbnailIcons } from "./GameThumbnail";
import { LogThisPlay } from "./LogThisPlay";
import { BIG_BUTTON } from "./picker/ScrollScreen";
import { Rating } from "./Rating";
import { TieBreak, type TieBreakAction } from "./TieBreak";
import type { TieBreakInfo } from "@/lib/pick-sessions";
import { apiFetch } from "@/lib/api-client";
import { useSignedIn } from "@/lib/signed-in";

interface GameResult {
  id: string;
  name: string;
  image: string | null;
  rating: number | null;
  likes: number;
  picks: number;
  skips: number;
  likedBy: string[];
  pickedBy: string[];
  isUnanimous: boolean;
}

interface PlayerInfo {
  id: string;
  name: string;
  isHost: boolean;
  status: string;
}

interface SessionResultsProps {
  sessionCode: string;
  players: PlayerInfo[];
  voterCount: number;
  unanimousMatches: GameResult[];
  rankedResults: GameResult[];
  tieBreak?: TieBreakInfo | null;
  playerId?: string;
  isHost?: boolean;
  onTieBreak?: (action: TieBreakAction, gameId?: string) => Promise<void>;
  onClose: () => void;
}

function GameResultCard({ game, rank, totalPlayers, action }: { game: GameResult; rank?: number; totalPlayers: number; action?: React.ReactNode }) {
  const positiveVotes = game.likes + game.picks;
  const votePercentage = totalPlayers ? Math.round((positiveVotes / totalPlayers) * 100) : 0;

  return (
    <div className={cn("flex items-center gap-3 p-3", game.isUnanimous && "bg-primary/10")}>
      {/* Rank or Trophy */}
      <div className="shrink-0 w-7 flex items-center justify-center">
        {game.isUnanimous ? (
          <Trophy className="size-5 text-primary" />
        ) : rank ? (
          <span className="text-sm font-semibold text-muted-foreground">#{rank}</span>
        ) : null}
      </div>

      <GameThumbnail
        src={game.image}
        alt={game.name}
        size="md"
        className="shrink-0"
        fallbackIcon={GameThumbnailIcons.star}
      />

      {/* Game Info */}
      <div className="flex-1 min-w-0">
        <h3 className="font-semibold truncate">{game.name}</h3>
        <div className="flex items-center gap-3 text-sm">
          {!!game.rating && <Rating value={game.rating} />}
          <span className="text-muted-foreground flex items-center gap-1">
            <Heart className="size-3 fill-current" />
            {positiveVotes}/{totalPlayers}
          </span>
        </div>
        {/* Liked by */}
        <p className="text-muted-foreground text-xs truncate">
          {[...game.pickedBy.map(n => `⭐ ${n}`), ...game.likedBy].join(", ")}
        </p>
      </div>

      {/* Vote Percentage */}
      <div className="shrink-0 text-right">
        <span className="text-lg font-semibold tabular-nums">
          {votePercentage}%
        </span>
        {game.picks > 0 && (
          <span className="block text-xs text-muted-foreground whitespace-nowrap">{game.picks} must play</span>
        )}
      </div>
      {action}
    </div>
  );
}

export default function SessionResults({
  sessionCode,
  players,
  voterCount,
  unanimousMatches,
  rankedResults,
  tieBreak,
  playerId = "",
  isHost = false,
  onTieBreak,
  onClose,
}: SessionResultsProps) {
  const hasUnanimous = unanimousMatches.length > 0;
  const topPick = hasUnanimous ? unanimousMatches[0] : rankedResults[0];

  // Signed-in users can log a play; which games already were, the server knows
  const signedIn = useSignedIn();
  const [loggedIds, setLoggedIds] = useState<string[]>([]);
  useEffect(() => {
    if (!signedIn) return;
    apiFetch<{ loggedGameIds?: string[] }>(`/api/plays/defaults?sessionCode=${sessionCode}`)
      .then((data) => setLoggedIds(data.loggedGameIds ?? []))
      // The dialog checks again, and the server refuses a second log
      .catch((error) => console.error("Failed to check logged plays:", error));
  }, [signedIn, sessionCode]);

  const logButton = (game: GameResult, compact = true) =>
    signedIn && (
      <LogThisPlay
        key={game.id}
        game={game}
        sessionCode={sessionCode}
        logged={loggedIds.includes(game.id)}
        compact={compact}
        className={compact ? undefined : cn(BIG_BUTTON, "w-full mt-4")}
      />
    );

  const topLabel =
    tieBreak?.status === "done"
      ? "Tie-break winner"
      : tieBreak
        ? "Tied for first"
        : hasUnanimous ? "Everyone's Choice" : "Top Pick";

  // Limit results shown to avoid overwhelming mobile users
  const maxOtherResults = 5;

  const list = "divide-y overflow-hidden rounded-xl border bg-card";
  const listTitle = "text-muted-foreground text-sm font-medium mb-2";

  return (
    <div className="min-h-full pt-18 pb-8 px-4 animate-in fade-in zoom-in-95 duration-500 overflow-y-auto" data-allow-scroll>
      <div className="max-w-md w-full mx-auto">
        {/* Header */}
        <div className="text-center mb-6">
          <p className="text-muted-foreground text-sm mb-2">
            {players.length} {players.length === 1 ? "player" : "players"} · Session {sessionCode}
          </p>

          {hasUnanimous ? (
            <>
              <h1 className="text-3xl font-semibold tracking-tight mb-1">Perfect Match!</h1>
              <p className="text-muted-foreground">Everyone agreed on {unanimousMatches.length === 1 ? "this game" : "these games"}!</p>
            </>
          ) : (
            <>
              <h1 className="text-3xl font-semibold tracking-tight mb-1">Results Are In!</h1>
              <p className="text-muted-foreground">No perfect match, but here are the top picks</p>
            </>
          )}
        </div>

        {tieBreak && onTieBreak && (
          <TieBreak
            tieBreak={tieBreak}
            games={[...unanimousMatches, ...rankedResults]}
            playerId={playerId}
            isHost={isHost}
            onAction={onTieBreak}
          />
        )}

        {/* Winner Card */}
        {topPick && (
          <div className="rounded-2xl border border-primary/50 bg-card p-5 mb-6 text-center">
            <GameThumbnail
              src={topPick.image}
              alt={topPick.name}
              size="full"
              aspectRatio="4/3"
              className="rounded-xl short:max-w-60 short:mx-auto"
              fallbackIcon={GameThumbnailIcons.star}
            />
            <p className="mt-4 flex items-center justify-center gap-2 text-sm font-semibold">
              <Trophy className="size-4 text-primary" />
              {topLabel}
            </p>
            <h2 className="text-2xl font-semibold tracking-tight break-words">{topPick.name}</h2>
            <div className="flex items-center justify-center gap-3 mt-1">
              {!!topPick.rating && <Rating value={topPick.rating} />}
              <span className="text-muted-foreground flex items-center gap-1">
                <Heart className="size-4 fill-current text-success" />
                {topPick.likes + topPick.picks}{" "}
                {topPick.likes + topPick.picks === 1 ? "like" : "likes"}
                {topPick.picks > 0 && ` · ${topPick.picks} must play`}
              </span>
            </div>
            {logButton(topPick, false)}
          </div>
        )}

        {/* Results List - no scrolling, limited items */}
        {hasUnanimous && unanimousMatches.length > 1 && (
          <div className="mb-6">
            <h3 className={listTitle}>All Perfect Matches</h3>
            <div className={list}>
              {unanimousMatches.slice(1, maxOtherResults + 1).map((game) => (
                <GameResultCard
                  key={game.id}
                  game={game}
                  totalPlayers={voterCount}
                  action={logButton(game)}
                />
              ))}
            </div>
          </div>
        )}

        {rankedResults.length > (hasUnanimous ? 0 : 1) && (
          <div className="mb-6">
            <h3 className={listTitle}>{hasUnanimous ? "Other Popular Games" : "Ranked by Votes"}</h3>
            <div className={list}>
              {rankedResults.slice(hasUnanimous ? 0 : 1, maxOtherResults).map((game, index) => (
                <GameResultCard
                  key={game.id}
                  game={game}
                  rank={hasUnanimous ? index + 1 : index + 2}
                  totalPlayers={voterCount}
                  action={logButton(game)}
                />
              ))}
            </div>
          </div>
        )}

        {!topPick && (
          <div className="text-center py-12">
            <p className="text-muted-foreground">No votes recorded yet.</p>
          </div>
        )}

        <Button variant="outline" onClick={onClose} className={cn(BIG_BUTTON, "w-full")}>
          Back to Collection
        </Button>
      </div>
    </div>
  );
}
