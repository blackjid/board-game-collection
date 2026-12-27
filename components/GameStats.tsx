import Link from "next/link";
import { formatDay } from "@/lib/format-day";
import type { GameStats as Stats } from "@/lib/stats";

export function GameStats({ stats }: { stats: Stats }) {
  const coop = stats.coopWon + stats.coopLost;
  const versus = stats.plays - coop;
  return (
    <section className="mb-6 sm:mb-8">
      <h2 className="text-base sm:text-lg font-semibold text-muted-foreground mb-2 sm:mb-3">
        Stats
      </h2>
      {stats.plays === 0 ? (
        <p className="text-sm text-muted-foreground">Not played yet.</p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Total plays</dt>
          <dd>{stats.plays}</dd>
          <dt className="text-muted-foreground">Last played</dt>
          <dd>{formatDay(stats.lastPlayed!)}</dd>
          {versus > 0 && (
            <>
              <dt className="text-muted-foreground">Winners</dt>
              <dd>
                {stats.decided === 0 ? (
                  "No winner marked yet"
                ) : (
                  <>
                    <ul className="flex flex-wrap gap-x-3 gap-y-1">
                      {stats.winners.map((winner) => (
                        <li key={winner.id}>
                          <Link href={`/players/${winner.id}`} className="hover:text-primary hover:underline">
                            {winner.name}
                          </Link>{" "}
                          <span className="text-muted-foreground">×{winner.count}</span>
                        </li>
                      ))}
                      {stats.guestWins > 0 && (
                        <li>
                          Guests <span className="text-muted-foreground">×{stats.guestWins}</span>
                        </li>
                      )}
                    </ul>
                    {stats.decided < versus && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        From the {stats.decided} of {versus} {coop > 0 && "competitive "}plays with a winner marked.
                      </p>
                    )}
                  </>
                )}
              </dd>
            </>
          )}
          {coop > 0 && (
            <>
              <dt className="text-muted-foreground">Co-op</dt>
              <dd>
                Won {stats.coopWon} of {coop}
              </dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}
