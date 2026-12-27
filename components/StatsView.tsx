import Link from "next/link";
import { BarList } from "@/components/BarList";
import { ColumnChart, peaks, type Column } from "@/components/ColumnChart";
import { GameLine, StatNumbers, StatSection } from "@/components/StatBlocks";
import { MIN_DECIDED_FOR_RATE, type PlayerTally, type Stats } from "@/lib/stats";
import { cn } from "@/lib/utils";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

const names = (items: { name: string }[]) => items.map((i) => i.name).join(", ");

/** A tie between many says nothing: name a few, count the rest */
const leaders = (items: { name: string }[]) =>
  items.length > 3 ? `${items.length} tied` : names(items);

type Recap = NonNullable<Stats["recap"]>;

function columns({ year, firstYear, timeline }: Recap): Column[] {
  return timeline.map((value, i) => {
    if (year !== "all") return { label: MONTHS[i], value };
    // Many years have no room for four digits each on a phone
    const label = String(firstYear + i);
    return { label, value, short: timeline.length > 8 ? `’${label.slice(-2)}` : undefined };
  });
}

function Summary({ recap, hIndex }: { recap: Recap; hIndex: number }) {
  const allTime = recap.year === "all";
  const items = columns(recap);
  const busiest = peaks(items);
  // Says which years, so a printed page does too
  const title = !allTime
    ? `Plays per month in ${recap.year}`
    : `Plays per year, ${recap.olderYears ? `latest ${items.length} years` : "all time"}`;

  return (
    <>
      <StatNumbers
        items={[
          {
            value: recap.plays,
            label: `${recap.plays === 1 ? "play" : "plays"} on ${plural(recap.days, "day")}`,
          },
          {
            value: recap.games,
            label: recap.games === 1 ? "different game" : "different games",
          },
          // Over all time every game was once new
          ...(allTime ? [] : [{ value: recap.newGames, label: "played for the first time" }]),
          {
            value: hIndex,
            label: `H-index${allTime ? "" : ", all time"}: ${plural(hIndex, "game")} played ${plural(hIndex, "time")} or more`,
          },
        ]}
      />

      <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-1 text-sm">
        {[
          ["Top game", `${leaders(recap.topGames)} (${recap.topGames[0].count})`],
          ["Most active", recap.mostActive.length ? leaders(recap.mostActive) : "No tracked players"],
          [
            "Most wins",
            recap.mostWins.length
              ? `${leaders(recap.mostWins)} (${recap.mostWins[0].wins})`
              : recap.decided
                ? "Only guests won"
                : "No competitive winner",
          ],
        ].map(([term, value]) => (
          <div key={term} className="flex min-w-0 gap-2">
            <dt className="shrink-0 text-muted-foreground">{term}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>

      <StatSection
        title={title}
        aside={
          busiest.length > 0 &&
          (busiest.length > 1
            ? `Busiest: ${busiest.map((c) => c.label).join(", ")} (${busiest[0].value})`
            : `Busiest: ${busiest[0].label}, ${busiest[0].value}`)
        }
        className="mt-8 border-t border-border pt-7"
      >
        <ColumnChart label={title} unit="play" items={items} />
      </StatSection>
    </>
  );
}

function PlayerTable({ players }: { players: PlayerTally[] }) {
  const cell = "h-11 border-b border-border pl-3 text-right tabular-nums";

  return (
    <table className="w-full text-sm" aria-label="Players by plays">
      <thead>
        <tr className="text-[13px] text-muted-foreground">
          <th scope="col" className={cn(cell, "w-full pl-0 text-left font-medium")}>
            Player
          </th>
          <th scope="col" className={cn(cell, "font-medium")}>
            Plays
          </th>
          <th scope="col" className={cn(cell, "font-medium")}>
            Wins
          </th>
          <th scope="col" className={cn(cell, "whitespace-nowrap font-medium")}>
            Win rate
          </th>
        </tr>
      </thead>
      <tbody>
        {players.map((p) => (
          <tr key={p.id} className="hover:bg-muted/60">
            {/* max-w-0 lets a long name wrap instead of widening the table */}
            <th scope="row" className={cn(cell, "max-w-0 break-words pl-0 text-left font-medium")}>
              <Link href={`/players/${p.id}`} className="block py-2.5 hover:underline">
                {p.name}
              </Link>
            </th>
            <td className={cell}>{p.plays}</td>
            <td className={cn(cell, "whitespace-nowrap")}>
              {p.wins}
              {p.decided > 0 && <span className="text-muted-foreground"> of {p.decided}</span>}
            </td>
            <td className={cn(cell, "font-semibold")}>
              {p.decided >= MIN_DECIDED_FOR_RATE ? (
                `${Math.round((p.wins / p.decided) * 100)}%`
              ) : (
                <>
                  <span aria-hidden="true" className="text-muted-foreground">
                    –
                  </span>
                  <span className="sr-only">Too few results</span>
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function StatsView({ stats }: { stats: Stats }) {
  const { recap, neverPlayed } = stats;

  return (
    <>
      {recap ? (
        <Summary recap={recap} hIndex={stats.hIndex} />
      ) : (
        <div className="py-6">
          <h2 className="text-lg font-semibold">No plays logged yet</h2>
          <p className="mt-1 text-muted-foreground">
            Statistics appear after your first play.{" "}
            <Link href="/plays" className="text-primary underline">
              Log a play
            </Link>
          </p>
        </div>
      )}

      <div className="mt-9 grid items-start gap-x-16 gap-y-9 lg:grid-cols-2">
        {recap && (
          <>
            <StatSection title="Most played">
              <ul aria-label="Most played games">
                {recap.mostPlayed.map((game) => (
                  <GameLine key={game.id} {...game} meta={plural(game.count, "play")} />
                ))}
              </ul>
            </StatSection>

            <StatSection title="Players" aside="By plays">
              {recap.players.length ? (
                <PlayerTable players={recap.players} />
              ) : (
                <p className="text-sm text-muted-foreground">No tracked players.</p>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Wins and win rate count only plays with a result (a winner marked, or a co-op
                loss); a rate needs {MIN_DECIDED_FOR_RATE} of them. “Most wins” leaves co-op out. Guests are
                not listed.
                {recap.guestPlays > 0 && ` Plays with guests: ${recap.guestPlays}.`}
              </p>
            </StatSection>

            <StatSection title="Locations">
              {recap.locations.length ? (
                <BarList
                  label="Plays by location"
                  unit="play"
                  items={recap.locations.map((l) => ({ key: l.id, label: l.name, value: l.count }))}
                />
              ) : (
                <p className="text-sm text-muted-foreground">No locations recorded.</p>
              )}
              {recap.locations.length > 0 && recap.noLocation > 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Plays without a location: {recap.noLocation}
                </p>
              )}
            </StatSection>
          </>
        )}

        <StatSection title="Never played" aside="Base games in the collection, all time">
          {neverPlayed.length === 0 ? (
            <p className="text-sm text-muted-foreground">No unplayed games.</p>
          ) : (
            <details>
              <summary className="flex min-h-10 cursor-pointer items-center gap-2 text-sm before:content-['▸'] [details[open]>&]:before:content-['▾'] [&::-webkit-details-marker]:hidden">
                {plural(neverPlayed.length, "game")}
              </summary>
              <ul className="mt-1 text-sm">
                {neverPlayed.map((game) => (
                  <li key={game.id}>
                    <Link
                      href={`/game/${game.id}`}
                      className="block break-words py-2.5 hover:underline md:py-1"
                    >
                      {game.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </StatSection>
      </div>
    </>
  );
}
