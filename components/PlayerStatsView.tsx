import Link from "next/link";
import { BarList } from "@/components/BarList";
import { Cover, GameLine, StatNumbers, StatSection } from "@/components/StatBlocks";
import { formatDay } from "@/lib/format-day";
import { outcomeLabel } from "@/lib/play-result";
import { MIN_DECIDED_FOR_RATE, type PlayerStats } from "@/lib/stats";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export function PlayerStatsView({ stats }: { stats: PlayerStats }) {
  if (stats.plays === 0) {
    return <p className="text-muted-foreground">No plays logged for this player yet.</p>;
  }

  const rated = stats.decided >= MIN_DECIDED_FOR_RATE;

  return (
    <>
      <StatNumbers
        items={[
          {
            value: stats.plays,
            label: `${stats.plays === 1 ? "play" : "plays"}, last on ${formatDay(stats.lastPlayed!)}`,
          },
          {
            value: stats.wins,
            label: `${stats.wins === 1 ? "win" : "wins"} in ${plural(stats.decided, "play")} with a result`,
          },
          {
            value: rated ? `${Math.round((stats.wins / stats.decided) * 100)}%` : "–",
            label: rated
              ? "win rate, only plays with a result"
              : `win rate needs ${MIN_DECIDED_FOR_RATE} plays with a result`,
          },
        ]}
      />

      <div className="mt-8 grid items-start gap-x-16 gap-y-9 border-t border-border pt-7 lg:grid-cols-2">
        <StatSection title="Favourite games">
          <ul aria-label="Favourite games">
            {stats.favouriteGames.map((game) => (
              <GameLine
                key={game.id}
                {...game}
                detail={game.wins ? plural(game.wins, "win") : undefined}
                meta={plural(game.count, "play")}
              />
            ))}
          </ul>
        </StatSection>

        <StatSection title="Usual partners" aside="Plays together">
          {stats.partners.length ? (
            <BarList
              label="Plays together"
              unit="play"
              items={stats.partners.map((p) => ({
                key: p.id,
                label: p.name,
                value: p.count,
                href: `/players/${p.id}`,
              }))}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No plays with other tracked players.</p>
          )}
        </StatSection>

        <StatSection title="Recent plays" className="lg:col-span-2">
          <ul className="divide-y divide-border">
            {stats.recentPlays.map((play) => (
              <li key={play.id} className="relative flex items-center gap-3.5 py-2.5 hover:bg-muted/60">
                <Cover src={play.image} />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/game/${play.gameId}`}
                    className="block break-words font-medium after:absolute after:inset-0"
                  >
                    {play.gameName}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {outcomeLabel(play.outcome) ??
                      (play.winners.length
                        ? `${play.won ? "Won. " : ""}Winner: ${play.winners.join(", ")}`
                        : "No winner marked")}
                  </p>
                </div>
                <span className="shrink-0 text-sm text-muted-foreground">
                  {formatDay(play.playedAt)}
                </span>
              </li>
            ))}
          </ul>
        </StatSection>
      </div>
    </>
  );
}
