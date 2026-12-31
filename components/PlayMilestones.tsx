import { cn } from "@/lib/utils";
import type { GamePlayData, PlayMilestone } from "@/types/play";

const LABELS: Record<PlayMilestone, string> = { first: "First play", best: "Best score" };

/** A quiet word beside a play that is the game's first, or holds its best score */
export function PlayMilestones({ play, className }: { play: GamePlayData; className?: string }) {
  return play.milestones?.map((milestone) => (
    <span
      key={milestone}
      className={cn(
        "inline-block rounded-full border border-border px-2 align-middle text-xs leading-5 font-normal whitespace-nowrap text-muted-foreground",
        className
      )}
    >
      {LABELS[milestone]}
    </span>
  ));
}
