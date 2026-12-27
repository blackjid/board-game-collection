import { Trophy } from "lucide-react";
import { PlayerName } from "@/components/PlayerName";
import { outcomeLabel, type PlayOutcome } from "@/lib/play-result";
import { cn } from "@/lib/utils";
import type { GamePlayPlayer } from "@/types/play";

/** The players of a play in a list, with the result, teams and scores */
export function PlayPlayers({
  outcome,
  players,
}: {
  outcome: PlayOutcome;
  players: GamePlayPlayer[];
}) {
  const result = outcomeLabel(outcome);
  // Teammates side by side
  const shown =
    outcome === "team"
      ? [...players].sort((a, b) => (a.team ?? "").localeCompare(b.team ?? ""))
      : players;

  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-2">
      {result && <span className="text-xs font-medium">{result}</span>}
      {shown.map((player) => (
        <span
          key={player.id}
          className={cn(
            "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs",
            player.isWinner ? "bg-primary/20 text-warning" : "bg-muted text-muted-foreground"
          )}
        >
          {player.isWinner && <Trophy className="size-3" />}
          <PlayerName player={player} />
          {player.score !== null && (
            <span className="font-semibold tabular-nums">{player.score}</span>
          )}
          {player.team && <span>· Team {player.team}</span>}
        </span>
      ))}
    </div>
  );
}
