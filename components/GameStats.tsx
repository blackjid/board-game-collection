import Link from "next/link";
import type { GameStats as Stats } from "@/lib/stats";

/** Under the game page's plays: who wins, and how co-op goes */
export function GameStats({ stats }: { stats: Stats }) {
  const coop = stats.coopWon + stats.coopLost;
  const versus = stats.plays - coop;
  if (stats.plays === 0) {
    return <p className="text-sm text-muted-foreground">Not played yet.</p>;
  }
  return (
    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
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
                      <Link href={`/players/${winner.id}`} className="hover:underline">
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
                    From the {stats.decided} of {versus} {coop > 0 && "competitive "}plays with a winner
                    marked.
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
  );
}
