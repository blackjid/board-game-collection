"use client";

import { CloudUpload } from "lucide-react";

import { useViewerId } from "@/lib/signed-in";
import { cn } from "@/lib/utils";
import { useWaitingPlays } from "@/lib/waiting-plays";

/**
 * On the way to the plays page: how many plays wait on this device. Calm while
 * they send themselves, red once one needs its owner
 */
export function WaitingBadge({ compact, className }: { compact?: boolean; className?: string }) {
  const plays = useWaitingPlays(useViewerId());
  if (plays.length === 0) return null;
  const refused = plays.filter((play) => play.refused).length;
  const count = refused || plays.length;
  const words = refused
    ? `${count} ${count === 1 ? "needs" : "need"} a fix`
    : `${count} waiting to be sent`;

  return (
    <span
      title={words}
      className={cn(
        "flex items-center justify-center gap-1 tabular-nums",
        compact
          ? "h-4 min-w-4 rounded-full px-1 text-[11px] leading-none font-semibold"
          : "text-[13px] font-normal",
        compact && (refused ? "bg-destructive text-background" : "bg-foreground text-background"),
        !compact && refused > 0 && "font-medium text-destructive",
        className
      )}
    >
      {!compact && <CloudUpload className="size-3.5" aria-hidden />}
      <span aria-hidden>{count}</span>
      <span className="sr-only">, {words}</span>
    </span>
  );
}
