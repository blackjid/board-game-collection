import { outcomeLabel } from "@/lib/play-result";
import Link from "next/link";
import { BarList } from "@/components/BarList";
import { StatSection, StatTile } from "@/components/StatBlocks";
import { formatDay } from "@/lib/format-day";
import { MIN_DECIDED_FOR_RATE, type PlayerStats } from "@/lib/stats";

export function PlayerStatsView({ stats }: { stats: PlayerStats }) {
  if (stats.plays === 0) {
    return <p className="text-muted-foreground">No plays logged for this player yet.</p>;
  }

  const rated = stats.decided >= MIN_DECIDED_FOR_RATE;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <StatTile
          label="Plays"
          value={stats.plays}
          note={`Last on ${formatDay(stats.lastPlayed!)}`}
        />
        <StatTile
          label="Wins"
          value={stats.wins}
          note={`In ${stats.decided} ${stats.decided === 1 ? "play" : "plays"} with a result`}
        />
        <StatTile
          label="Win rate"
          value={rated ? `${Math.round((stats.wins / stats.decided) * 100)}%` : "—"}
          note={
            rated
              ? "Only plays with a winner marked"
              : `Needs ${MIN_DECIDED_FOR_RATE} plays with a winner marked`
          }
        />
      </dl>

      <StatSection title="Favourite games">
        <BarList
          label="Favourite games"
          unit="play"
          items={stats.favouriteGames.map((g) => ({
            key: g.id,
            label: g.name,
            value: g.count,
            href: `/game/${g.id}`,
            detail: g.wins ? `${g.wins} ${g.wins === 1 ? "win" : "wins"}` : undefined,
          }))}
        />
      </StatSection>

      <StatSection title="Usual partners">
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

      <StatSection title="Recent plays">
        <ul className="divide-y divide-border">
          {stats.recentPlays.map((play) => (
            <li key={play.id} className="py-2 first:pt-0 last:pb-0 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/game/${play.gameId}`} className="font-medium hover:text-primary hover:underline">
                  {play.gameName}
                </Link>
                <span className="shrink-0 text-muted-foreground">{formatDay(play.playedAt)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {outcomeLabel(play.outcome) ??
                  (play.winners.length
                    ? `${play.won ? "Won. " : ""}Winner: ${play.winners.join(", ")}`
                    : "No winner marked")}
              </p>
            </li>
          ))}
        </ul>
      </StatSection>
    </div>
  );
}
