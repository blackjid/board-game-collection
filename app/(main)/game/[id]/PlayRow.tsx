import { format } from "date-fns";
import { MoreVertical, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PlayMilestones } from "@/components/PlayMilestones";
import { PlayerName } from "@/components/PlayerName";
import { outcomeLabel } from "@/lib/play-result";
import { cn } from "@/lib/utils";
import type { GamePlayData } from "@/types/play";

/** One play of the game: date, who played with the winners marked, where */
export function PlayRow({
  play,
  onPlayAgain,
  onEdit,
  onDelete,
  onTrackGuest,
}: {
  play: GamePlayData;
  onPlayAgain: () => void;
  /** Left out for those who may not change the play */
  onEdit?: () => void;
  onDelete?: () => void;
  /** Left out for those who may not add players */
  onTrackGuest?: (name: string) => void;
}) {
  const date = new Date(play.playedAt);
  const day = format(date, date.getFullYear() === new Date().getFullYear() ? "MMM d" : "MMM d, yyyy");
  const result = outcomeLabel(play.outcome);
  // Winners first, or teammates side by side
  const players = [...play.players].sort((a, b) =>
    play.outcome === "team"
      ? (a.team ?? "").localeCompare(b.team ?? "")
      : Number(b.isWinner) - Number(a.isWinner)
  );
  const where = [play.location, play.duration ? `${play.duration} min` : null].filter(Boolean).join(", ");

  return (
    <li className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-border py-2 text-sm @xl:grid-cols-[5.5rem_minmax(0,1fr)_auto_auto]">
      <span className="font-medium">{day}</span>
      <div className="col-span-2 row-start-2 min-w-0 @xl:col-span-1 @xl:col-start-2 @xl:row-start-1">
        <p className="flex flex-wrap gap-x-3.5 gap-y-1">
          {result && <span className="font-medium">{result}</span>}
          {players.map((player) => (
            <span
              key={player.id}
              className={cn(player.isWinner ? "font-semibold text-warning" : "text-muted-foreground")}
            >
              <PlayerName player={player} onTrackGuest={onTrackGuest} />
              {player.score !== null && ` ${player.score}`}
              {player.team && ` · Team ${player.team}`}
              {player.isWinner && <span className="sr-only"> (winner)</span>}
            </span>
          ))}
          <PlayMilestones play={play} />
        </p>
        {play.expansionsUsed && play.expansionsUsed.length > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            With: {play.expansionsUsed.map((e) => e.name).join(", ")}
          </p>
        )}
        {play.notes && (
          <p className="mt-1 whitespace-pre-line break-words italic text-muted-foreground">
            &ldquo;{play.notes}&rdquo;
          </p>
        )}
      </div>
      <span className="col-span-2 row-start-3 break-words text-muted-foreground @xl:col-span-1 @xl:col-start-3 @xl:row-start-1 @xl:max-w-56 @xl:text-right">
        {where}
      </span>
      <div className="col-start-2 row-start-1 @xl:col-start-4 print:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Actions for play from ${day}`}
                className="size-10 transition-opacity md:size-9 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:data-popup-open:opacity-100 pointer-coarse:opacity-100"
              />
            }
          >
            <MoreVertical className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onPlayAgain}>
              <RotateCcw className="size-4" />
              Play again
            </DropdownMenuItem>
            {onEdit && (
              <DropdownMenuItem onClick={onEdit}>
                <Pencil className="size-4" />
                Edit play
              </DropdownMenuItem>
            )}
            {onDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={onDelete}>
                  <Trash2 className="size-4" />
                  Delete play
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
