import { ratingTextClass } from "@/lib/rating";
import { cn } from "@/lib/utils";

/** A game's rating as a coloured number; a dash without one */
export function Rating({ value, className }: { value: number | null; className?: string }) {
  return (
    <span className={cn("font-semibold tabular-nums", value ? ratingTextClass(value) : "text-muted-foreground", className)}>
      <span className="sr-only">Rating </span>
      {value ? value.toFixed(1) : "–"}
    </span>
  );
}
