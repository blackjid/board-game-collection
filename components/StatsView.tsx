import Link from "next/link";
import { BarList } from "@/components/BarList";
import { ColumnChart } from "@/components/ColumnChart";
import { StatSection, StatTile } from "@/components/StatBlocks";
import { cn } from "@/lib/utils";
import type { PlayerTally, Ranked, Stats } from "@/lib/stats";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const names = (items: { name: string }[]) => items.map((i) => i.name).join(", ") || "None";

const gameItems = (games: Ranked[]) =>
  games.map((g) => ({ key: g.id, label: g.name, value: g.count, href: `/game/${g.id}` }));

const playerItems = (players: PlayerTally[]) =>
  players.map((p) => ({
    key: p.id,
    label: p.name,
    value: p.plays,
    href: `/players/${p.id}`,
    detail: p.decided ? `${p.wins} ${p.wins === 1 ? "win" : "wins"} of ${p.decided}` : undefined,
  }));

/** A tie between many says nothing: name a few, count the rest */
const leaders = (items: { name: string }[]) =>
  items.length > 3 ? `${items.length} tied` : names(items);

function Recap({ recap, years }: { recap: NonNullable<Stats["recap"]>; years: number[] }) {
  return (
    <StatSection title={`${recap.year} recap`}>
      {years.length > 1 && (
        <nav aria-label="Year" className="mb-3 flex flex-wrap gap-2">
          {years.map((year) => (
            <Link
              key={year}
              href={`/stats?year=${year}`}
              scroll={false}
              aria-current={year === recap.year ? "page" : undefined}
              className={cn(
                "rounded-md border border-border px-3 py-1 text-sm",
                year === recap.year
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              )}
            >
              {year}
            </Link>
          ))}
        </nav>
      )}

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label="Plays" value={recap.plays} />
        <StatTile label="Days with a play" value={recap.days} />
        <StatTile label="Different games" value={recap.games} />
        <StatTile label="Played for the first time" value={recap.newGames} />
      </dl>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Top game</dt>
        <dd>
          {leaders(recap.topGames)} ({recap.topGames[0].count})
        </dd>
        <dt className="text-muted-foreground">Most active</dt>
        <dd>{recap.mostActive.length ? leaders(recap.mostActive) : "No tracked players"}</dd>
        <dt className="text-muted-foreground">Most wins</dt>
        <dd>
          {recap.mostWins.length
            ? `${leaders(recap.mostWins)} (${recap.mostWins[0].wins})`
            : recap.decided
              ? "Only guests won"
              : "No winner marked"}
        </dd>
      </dl>

      <h3 className="mt-4 mb-2 text-sm font-semibold text-foreground">Plays per month</h3>
      <ColumnChart
        label={`Plays per month in ${recap.year}`}
        unit="play"
        items={recap.months.map((value, i) => ({ label: MONTHS[i], value }))}
      />
    </StatSection>
  );
}

export function StatsView({ stats }: { stats: Stats }) {
  return (
    <div className="space-y-4">
      {!stats.recap ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center">
          <h2 className="text-lg font-semibold text-foreground">No plays logged yet</h2>
          <p className="mt-1 text-muted-foreground">
            Statistics appear after your first play.{" "}
            <Link href="/plays" className="text-primary underline">
              Log a play
            </Link>
          </p>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <StatTile label="Total plays" value={stats.totalPlays} />
            <StatTile label="Games played" value={stats.gamesPlayed} />
            <StatTile
              label="H-index"
              value={stats.hIndex}
              note={`The largest number h where h games have been played at least h times each.`}
            />
          </dl>

          <Recap recap={stats.recap} years={stats.years} />

          <StatSection title="Most played games" note="All time">
            <BarList label="Most played games" unit="play" items={gameItems(stats.mostPlayed)} />
          </StatSection>

          <StatSection
            title="Players by plays"
            note="Wins are counted only in plays with a result (a winner marked, or a co-op loss): “2 wins of 3” means 3 such plays. Guests are not listed."
          >
            {stats.players.length ? (
              <BarList label="Players by plays" unit="play" items={playerItems(stats.players)} />
            ) : (
              <p className="text-sm text-muted-foreground">No tracked players yet.</p>
            )}
            {stats.guestPlays > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                Plays with guests: {stats.guestPlays}
              </p>
            )}
          </StatSection>

          <StatSection title="Locations">
            {stats.locations.length ? (
              <BarList
                label="Plays by location"
                unit="play"
                items={stats.locations.map((l) => ({ key: l.id, label: l.name, value: l.count }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No locations recorded.</p>
            )}
            {stats.locations.length > 0 && stats.noLocation > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                Plays without a location: {stats.noLocation}
              </p>
            )}
          </StatSection>
        </>
      )}

      <StatSection title="Never played" note="Base games in the collection with no play">
        {stats.neverPlayed.length === 0 ? (
          <p className="text-sm text-muted-foreground">No unplayed games.</p>
        ) : (
          <details>
            <summary className="cursor-pointer text-sm text-foreground">
              {stats.neverPlayed.length} {stats.neverPlayed.length === 1 ? "game" : "games"}
            </summary>
            <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              {stats.neverPlayed.map((game) => (
                <li key={game.id}>
                  <Link href={`/game/${game.id}`} className="hover:text-primary hover:underline">
                    {game.name}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </StatSection>
    </div>
  );
}
