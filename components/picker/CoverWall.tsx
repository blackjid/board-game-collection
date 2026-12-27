import Image from "next/image";
import { cn } from "@/lib/utils";

// Tiles by screen: the rest are not displayed, so their lazy images never load
const PHONE = 21; // also sideways
const TILES = 72;

/** The collection's covers, tilted and dimmed, behind the first question */
export function CoverWall({ games }: { games: { image: string | null }[] }) {
  const covers = [...new Set(games.flatMap((game) => game.image ?? []))].slice(0, TILES);
  if (covers.length === 0) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -inset-x-8 -inset-y-10 grid -rotate-4 scale-108 grid-cols-[repeat(auto-fill,minmax(max(110px,10vw),1fr))] max-sm:grid-cols-3 sm:portrait:grid-cols-7 content-start gap-4 opacity-60">
        {Array.from({ length: TILES }, (_, i) => (
          <div
            key={i}
            className={cn(
              "relative aspect-square",
              i >= PHONE && "max-sm:hidden [@media(max-height:500px)]:hidden"
            )}
          >
            <Image
              src={covers[i % covers.length]}
              alt=""
              fill
              // Smaller than the tile: dimmed covers need no detail
              sizes="(max-width: 640px) 64px, (max-width: 1100px) 96px, 128px"
              className="object-contain"
            />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-background/35" />
    </div>
  );
}
