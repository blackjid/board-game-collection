import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Cover, StatSection } from "@/components/StatBlocks";
import { PlayFilm } from "@/components/year-review/PlayFilm";
import { MovingLight } from "@/components/year-review/MovingLight";
import { formatKey } from "@/lib/play-day";
import { cn, counted } from "@/lib/utils";
import { writeFilm } from "@/lib/year-film";
import { boxScale, nameSome } from "@/lib/year-shelf";
import type { ReviewGame, YearReview } from "@/lib/year-review";

const SECTION = "mt-11 md:mt-14";
const plays = (count: number) => counted(count, "play");
const dayOfYear = (key: string) => formatKey(key, { month: "long", day: "numeric" });

/** A cover in its own shape, never cropped. Without a picture, its name */
function Box({ game, alt, className }: { game: Pick<ReviewGame, "name" | "image">; alt: string; className: string }) {
  return game.image ? (
    <Image
      src={game.image}
      alt={alt}
      width={256}
      height={256}
      className={cn("w-auto object-contain object-bottom", className)}
    />
  ) : (
    <span
      role="img"
      aria-label={alt || undefined}
      aria-hidden={!alt || undefined}
      className={cn("flex aspect-square items-end overflow-hidden bg-muted p-1 text-[11px] leading-tight break-words", className)}
    >
      <span className="line-clamp-3 min-w-0">{game.name}</span>
    </span>
  );
}

function Hero({ review }: { review: YearReview }) {
  const [game] = review.games;
  return (
    <div className="relative h-75 overflow-hidden rounded-2xl bg-stone-900 md:h-95 print:h-auto print:bg-transparent">
      {game.image && (
        <>
          <Image
            src={game.image}
            alt=""
            fill
            sizes="256px"
            loading="eager"
            className="scale-150 object-cover opacity-80 blur-3xl saturate-150 print:hidden"
          />
          <MovingLight key={game.image} src={game.image} />
        </>
      )}
      <Link href={`/game/${game.id}`} className="absolute inset-0 flex items-center justify-center p-8 print:static print:p-0">
        {game.image ? (
          <Image
            src={game.image}
            alt={game.name}
            width={640}
            height={640}
            loading="eager"
            className="h-auto max-h-full w-auto max-w-full rounded-md shadow-[0_12px_36px_#0008] print:shadow-none"
          />
        ) : (
          <span className="text-3xl font-semibold text-stone-50">{game.name}</span>
        )}
      </Link>
      <PlayFilm film={writeFilm(review)} />
    </div>
  );
}

function MostPlayed({ review }: { review: YearReview }) {
  const [top, ...others] = review.games;
  const next = others.slice(0, 3).filter((game) => game.count > 1);
  return (
    <section className="mt-7 md:mt-8" aria-label={top.count > 1 ? "Most played" : "A game of the year"}>
      <Hero review={review} />
      <div className="mt-3.5 flex items-baseline justify-between gap-4">
        <h2 className="min-w-0 text-[22px] font-semibold leading-7 tracking-tight break-words">{top.name}</h2>
        <p className="shrink-0 text-muted-foreground tabular-nums">{plays(top.count)}</p>
      </div>
      {top.count > 1 && <p className="mt-0.5 text-sm text-muted-foreground">Most played</p>}
      {next.length > 0 && (
        <ol start={2} aria-label="Played next most" className="mt-3.5">
          {next.map((game) => (
            <li key={game.id} className="border-t border-border">
              <Link href={`/game/${game.id}`} className="flex min-h-11 items-center justify-between gap-4 py-1.5 hover:underline">
                <span className="line-clamp-2 min-w-0">{game.name}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">{plays(game.count)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Shelf({ review }: { review: YearReview }) {
  const byId = new Map(review.games.map((game) => [game.id, game]));
  const most = review.games[0].count;
  return (
    <StatSection title="The year on a shelf" className={SECTION}>
      {/* Each box carries its piece of the board; the empty last one fills the row */}
      <ul className="flex flex-wrap gap-y-4 md:gap-y-5">
        {review.order.map((id) => {
          const game = byId.get(id)!;
          return (
            <li key={id} className="flex flex-[1_0_auto] items-end justify-center border-b-4 border-[#cdb497] px-1 dark:border-[#5c4a3d]">
              <Link
                href={`/game/${id}`}
                title={`${game.name}, ${plays(game.count)}`}
                style={{ "--box": boxScale(game.count, most) } as React.CSSProperties}
                className="hover:opacity-85"
              >
                <Box
                  game={game}
                  alt={`${game.name}, ${plays(game.count)}`}
                  className="h-[calc(var(--box)*3rem)] max-w-[calc(var(--box)*4.5rem)] rounded-t-[3px] md:h-[calc(var(--box)*3.75rem)] md:max-w-[calc(var(--box)*5.5rem)]"
                />
              </Link>
            </li>
          );
        })}
        <li aria-hidden className="flex-[999_0_0] border-b-4 border-[#cdb497] dark:border-[#5c4a3d]" />
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">
        {review.games.length > 1 ? `All ${review.games.length} games, as they came to the table.` : "The one game of the year."}
        {most > 1 && review.games.at(-1)!.count < most && " Bigger boxes were played more."}
      </p>
    </StatSection>
  );
}

function Months({ review }: { review: YearReview }) {
  return (
    <StatSection title="The game of each month" className={SECTION}>
      <ul className="grid grid-cols-6 gap-x-2 gap-y-4 md:grid-cols-12">
        {review.months.map(({ month, game }) => (
          <li key={month} className="min-w-0">
            <Link href={`/game/${game.id}`} title={game.name} className="flex flex-col items-center gap-2 hover:opacity-85">
              <span className="flex h-14 items-end justify-center">
                <Box game={game} alt={game.name} className="h-auto max-h-14 max-w-full rounded-[3px]" />
              </span>
              <span className="text-[13px] text-muted-foreground">
                {formatKey(`${review.year}-${String(month + 1).padStart(2, "0")}`, { month: "short" })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </StatSection>
  );
}

function Moments({ review }: { review: YearReview }) {
  const { biggestDay, streak, back, wonTogether } = review;
  const moments = [
    biggestDay && {
      label: "Biggest day",
      value: plays(biggestDay.plays),
      detail: [
        formatKey(biggestDay.day, { weekday: "long", month: "long", day: "numeric" }),
        biggestDay.people.length > 0 && `with ${nameSome(biggestDay.people)}`,
      ].filter(Boolean).join(", "),
    },
    streak && {
      label: "Best streak",
      value: `${streak.weeks} weeks in a row`,
      detail: `A play every week, ${dayOfYear(streak.from)} to ${dayOfYear(streak.to)}`,
    },
    back && { label: "Back on the table", value: back.game.name, detail: `First play since ${back.since}` },
    wonTogether && { label: "Won together", value: `${wonTogether.won} of ${wonTogether.plays}`, detail: "Co-op plays" },
  ].filter((moment) => !!moment);
  if (moments.length === 0) return null;

  return (
    <StatSection title="Moments" className={SECTION}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5.5 md:gap-x-10 md:gap-y-7">
        {moments.map(({ label, value, detail }) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd>
              <p className="mt-px text-[19px] font-semibold leading-[26px] tracking-tight break-words md:text-2xl md:leading-[30px]">
                {value}
              </p>
              <p className="mt-0.5 text-sm break-words text-muted-foreground">{detail}</p>
            </dd>
          </div>
        ))}
      </dl>
    </StatSection>
  );
}

function People({ review }: { review: YearReview }) {
  const { count, top, together, newcomers } = review.people;
  if (count === 0) return null;
  return (
    <StatSection title="Around the table" aside={count > top.length && `${count} people`} className={SECTION}>
      <ul>
        {top.map((person) => (
          <li key={person.id} className="border-t border-border first:border-0">
            <Link href={`/players/${person.id}`} className="flex items-center gap-3.5 py-2.5 hover:bg-muted/60">
              <Cover src={person.game.image} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold break-words">{person.name}</span>
                {person.times && (
                  <span className="mt-px line-clamp-2 text-sm text-muted-foreground">
                    {person.game.name}, {counted(person.times, "time")}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-muted-foreground tabular-nums">{plays(person.count)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {(newcomers.length > 0 || together) && (
        <div className="mt-3.5 space-y-1">
          {newcomers.length > 0 && <p>{nameSome(newcomers)} played for the first time this year.</p>}
          {together && (
            <p>
              {together.names.join(" and ")} shared a table most: {together.count} times.
            </p>
          )}
        </div>
      )}
    </StatSection>
  );
}

function NewGames({ games }: { games: ReviewGame[] }) {
  const played = games.filter((game) => game.count > 0).length;
  return (
    <StatSection
      title="New in the collection"
      aside={games.length > 1 && `${played} of ${games.length} played already`}
      className={SECTION}
    >
      <ul className="max-md:scroll-row flex gap-3 max-md:-mx-4 max-md:px-4 md:grid md:grid-cols-6 md:gap-x-4 md:gap-y-5">
        {games.map((game) => (
          <li key={game.id} className="w-28 shrink-0 md:w-auto md:min-w-0">
            <Link href={`/game/${game.id}`} className="block hover:opacity-85">
              <span className="flex h-28 items-end">
                <Box game={game} alt="" className="h-auto max-h-28 max-w-full rounded-[3px]" />
              </span>
              <span className="mt-2 line-clamp-2 text-sm leading-[18px]">{game.name}</span>
              <span className="block text-[13px] text-muted-foreground">{game.count ? plays(game.count) : "Not played yet"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </StatSection>
  );
}

export function YearReviewView({ review }: { review: YearReview }) {
  return (
    <>
      <p className="text-[34px] font-semibold leading-[1.08] tracking-tight text-balance md:text-[44px]">
        {plays(review.plays)} of {counted(review.games.length, "game")}
      </p>
      <p className="mt-2.5 text-muted-foreground">
        On {counted(review.days, "day")}.
        {review.more !== null && ` ${review.more} more than in ${review.year - 1}.`}
      </p>
      <MostPlayed review={review} />
      <Shelf review={review} />
      {review.months.length > 0 && <Months review={review} />}
      <Moments review={review} />
      <People review={review} />
      {review.newGames.length > 0 && <NewGames games={review.newGames} />}
      {review.newLists.length > 0 && (
        <StatSection title="New lists" className={SECTION}>
          <ul className="flex flex-wrap gap-2">
            {review.newLists.map((list) => (
              <li key={list.href} className="min-w-0">
                <Link
                  href={list.href}
                  className="flex min-h-10 items-center rounded-full border border-border bg-card px-3.5 text-[15px] break-words hover:bg-muted"
                >
                  {list.name}
                </Link>
              </li>
            ))}
          </ul>
        </StatSection>
      )}
      <Link
        href={`/stats?year=${review.year}`}
        className="mt-11 flex min-h-13 items-center justify-between border-t border-border font-medium hover:underline md:mt-14 print:hidden"
      >
        All statistics of {review.year}
        <ChevronRight className="size-[18px] text-muted-foreground" aria-hidden />
      </Link>
    </>
  );
}
