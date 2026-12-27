import { User } from "lucide-react";
import type { GameData } from "@/lib/game-data";
import { playerTag } from "@/lib/player-count";
import { cn } from "@/lib/utils";

interface PlayerTagProps {
  game: Pick<GameData, "minPlayers" | "maxPlayers"> & Partial<Pick<GameData, "playerCounts">>;
  className?: string;
}

/** Fewest, best (highlighted) and most players; nothing when unknown */
export function PlayerTag({ game, className }: PlayerTagProps) {
  const tag = playerTag(game.minPlayers, game.maxPlayers, game.playerCounts?.best);
  if (!tag) return null;

  return (
    <span
      role="img"
      aria-label={tag.label}
      title={tag.label}
      className={cn(
        "inline-flex h-[22px] items-center gap-[5px] whitespace-nowrap rounded-md bg-foreground/5 px-1.5 dark:bg-muted text-[13px] leading-none text-foreground tabular-nums",
        className
      )}
    >
      <User className="size-[13px] text-muted-foreground" />
      {tag.low && <span>{tag.low}</span>}
      {tag.best && (
        <span className="-mx-0.5 rounded-sm bg-foreground/15 px-[5px] py-[3px] font-semibold dark:bg-foreground/25">
          {tag.best}
        </span>
      )}
      {tag.high && <span>{tag.high}</span>}
    </span>
  );
}
