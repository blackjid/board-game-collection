import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { Dice6, HandHelping } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Rating } from "@/components/Rating";
import type { GameData } from "@/lib/game-data";
import { formatPlayerCounts } from "@/lib/player-count";
import { cn } from "@/lib/utils";

/** Cover, title, players and figures, over the blurred cover */
export function GameHero({
  game,
  image,
  canFilterHome,
  lentTo,
}: {
  game: GameData;
  image: string | null;
  canFilterHome: boolean;
  /** Who has it now. For signed-in viewers only */
  lentTo?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-5 pb-8 pt-1 lg:flex-row lg:items-end lg:gap-12 lg:pb-10 lg:pt-5">
      {image ? (
        <Image
          src={image}
          alt={`${game.name} box cover`}
          width={640}
          height={640}
          sizes="(max-width: 767px) 80vw, 320px"
          loading="eager"
          // Both sides only limited, so the cover keeps its shape
          className="h-auto max-h-48 w-auto max-w-full rounded shadow-2xl md:max-h-64 lg:max-h-90 lg:max-w-72 xl:max-w-80 print:shadow-none"
        />
      ) : (
        <div className="flex size-48 shrink-0 items-center justify-center rounded bg-muted lg:size-64 print:hidden">
          <Dice6 className="size-16 text-muted-foreground" aria-hidden />
        </div>
      )}

      <div className="w-full min-w-0 lg:flex-1">
        <h1 className="break-words text-4xl font-semibold leading-tight tracking-tight lg:text-5xl">
          {game.name}
        </h1>
        <p className="mt-2 text-base text-foreground/80">
          {game.designers.map((designer, i) => (
            <Fragment key={designer}>
              {i > 0 && ", "}
              {canFilterHome ? (
                <Link href={`/?designer=${encodeURIComponent(designer)}`} className="hover:underline">
                  {designer}
                </Link>
              ) : (
                <span>{designer}</span>
              )}
            </Fragment>
          ))}
          {game.designers.length > 0 && game.yearPublished ? ", " : null}
          {game.yearPublished}
        </p>
        {game.isExpansion && (
          <Badge variant="secondary" className="mt-3">
            Expansion
          </Badge>
        )}
        {lentTo && (
          <Badge className="mt-3 flex max-w-full px-2.5 py-1 text-[13px] [&>svg]:size-4">
            <HandHelping aria-hidden />
            <span className="truncate">Lent to {lentTo}</span>
          </Badge>
        )}
        <Players game={game} />
        <Figures game={game} />
      </div>
    </div>
  );
}

// More than this and the last box stands for the rest
const MAX_BOXES = 12;

/** Every number of players in the box, marking the best and recommended ones */
function Players({ game }: { game: GameData }) {
  const { minPlayers: min, maxPlayers: max } = game;
  const { best = [], recommended = [] } = game.playerCounts ?? {};
  // "5+" covers five and up
  const covers = (counts: string[], n: number) =>
    counts.some((c) => (c.endsWith("+") ? n >= parseInt(c, 10) : n === parseInt(c, 10)));

  let range: string | null = null;
  if (min && max) range = min === max ? `${min}` : `${min}–${max}`;
  else if (min) range = `${min}+`;
  else if (max) range = `up to ${max}`;

  const words = [
    range && `Players ${range}`,
    best.length > 0 && `best with ${formatPlayerCounts(best)}`,
    recommended.length > 0 && `recommended with ${formatPlayerCounts(recommended)}`,
  ].filter(Boolean);
  if (words.length === 0) return null;
  const caption = words.join(", ");

  const boxes = min && max && max >= min ? Math.min(max - min + 1, MAX_BOXES) : 0;

  return (
    <div className="mt-6">
      <p className="mb-1.5 text-[13px] text-foreground/80 first-letter:uppercase">{caption}</p>
      {boxes > 0 && (
        // The line above says the same
        <div aria-hidden className="flex flex-wrap gap-0.5 print:hidden">
          {Array.from({ length: boxes }, (_, i) => {
            const n = min! + i;
            return (
              <span
                key={n}
                className={cn(
                  "grid h-8 min-w-8 place-items-center rounded px-1 text-xs",
                  covers(best, n)
                    ? "bg-foreground font-semibold text-background"
                    : covers(recommended, n) || !game.playerCounts
                      ? "bg-foreground/15"
                      : "text-foreground/80 ring-1 ring-inset ring-foreground/20"
                )}
              >
                {i === MAX_BOXES - 1 && n < max! ? `${n}+` : n}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

// The same bands as the home page's weight filter
function weightName(weight: number) {
  if (weight <= 2) return "Light";
  if (weight <= 3) return "Medium";
  return weight <= 4 ? "Medium-heavy" : "Heavy";
}

function Figures({ game }: { game: GameData }) {
  const { minPlaytime, maxPlaytime } = game;
  const shortest = minPlaytime || maxPlaytime;
  const longest = maxPlaytime || minPlaytime;
  const figures: { label: string; value: React.ReactNode; note?: string }[] = [];
  if (shortest) {
    figures.push({
      label: "Time",
      value: `${shortest === longest ? shortest : `${shortest}–${longest}`} min`,
      note: "Per game",
    });
  }
  if (game.weight) {
    figures.push({ label: "Weight", value: weightName(game.weight), note: `${game.weight.toFixed(1)} of 5` });
  }
  if (game.rating) {
    figures.push({
      label: "Rating",
      value: <Rating value={game.rating} />,
      note: game.numRatings
        ? `${game.numRatings.toLocaleString("en-US")} ${game.numRatings === 1 ? "vote" : "votes"}`
        : undefined,
    });
  }
  if (game.bggRank) figures.push({ label: "BGG rank", value: game.bggRank.toLocaleString("en-US") });
  if (game.minAge) figures.push({ label: "Age", value: `${game.minAge}+` });
  if (figures.length === 0) return null;

  return (
    <dl className="mt-6 grid grid-cols-3 gap-x-4 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-6">
      {figures.map(({ label, value, note }) => (
        <div key={label} className="min-w-0 sm:flex-[1_1_7rem]">
          {/* Rating says its own name to screen readers */}
          <dt aria-hidden={label === "Rating" || undefined} className="text-[13px] text-foreground/80">
            {label}
          </dt>
          <dd className="mt-0.5 text-lg font-semibold">{value}</dd>
          {note && <dd className="text-[13px] text-foreground/80">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}
