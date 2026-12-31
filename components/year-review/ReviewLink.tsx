import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Cover } from "@/components/StatBlocks";

/** The way from a year's statistics to its review */
export function ReviewLink({ year, games }: { year: number; games: { id: string; image: string | null }[] }) {
  return (
    <Link
      href={`/stats/review?year=${year}`}
      className="mb-7 flex min-h-12 items-center gap-3.5 rounded-2xl border border-border bg-card px-3.5 py-3 hover:bg-muted/60 print:hidden"
    >
      <span className="flex items-center gap-1.5" aria-hidden>
        {games.slice(0, 3).map((game, i) => (
          <span key={game.id} className={i === 2 ? "max-md:hidden" : undefined}>
            <Cover src={game.image} />
          </span>
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{year} in review</span>
        <span className="block text-sm text-muted-foreground">The games, moments and people of the year</span>
      </span>
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
