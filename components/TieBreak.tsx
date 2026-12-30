"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BIG_BUTTON } from "./picker/ScrollScreen";
import { useConfirm } from "./useConfirm";
import type { TieBreakInfo } from "@/lib/pick-sessions";

export type TieBreakAction = "start" | "vote" | "end";

/** The one-round vote among the games tied for first, on the results screen */
export function TieBreak({
  tieBreak,
  games,
  playerId,
  isHost,
  onAction,
}: {
  tieBreak: TieBreakInfo;
  games: { id: string; name: string }[];
  playerId: string;
  isHost: boolean;
  onAction: (action: TieBreakAction, gameId?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const { status, gameIds, voterIds, votedPlayerIds, winnerId, counts } = tieBreak;
  const name = (id: string) => games.find((g) => g.id === id)?.name ?? "Unknown game";
  const voted = votedPlayerIds.includes(playerId);
  // Visitors, and players who never swiped, only watch
  const mayVote = voterIds.includes(playerId);
  const statusText = useRef<HTMLDivElement>(null);
  const [confirm, confirmDialog] = useConfirm();

  const run = async (action: TieBreakAction, gameId?: string) => {
    setBusy(true);
    await onAction(action, gameId);
    setBusy(false);
    // The button that was used is gone: go to what happened
    if (action === "vote") statusText.current?.focus();
  };

  const end = async () => {
    const missing = voterIds.length - votedPlayerIds.length;
    const sure =
      missing === 0 ||
      (await confirm({
        title: "End the tie-break?",
        description: `${missing} of ${voterIds.length} have not voted yet. This cannot be undone.`,
        confirmLabel: "End tie-break",
        destructive: true,
      }));
    if (sure) await run("end");
  };

  const level =
    !!counts && gameIds.filter((id) => counts[id] === counts[winnerId!]).length > 1;

  return (
    <section
      aria-label="Tie-break"
      className="mb-6 rounded-2xl border bg-card p-4 text-center"
    >
      <div ref={statusText} tabIndex={-1} aria-live="polite">
        {status === "available" && (
          <p>
            {gameIds.length} games are tied for first: {gameIds.map(name).join(", ")}.
          </p>
        )}
        {status === "open" && (
          <p>
            {voted ? "Vote sent. Waiting for the others." : "Tie-break: one vote each."}{" "}
            {votedPlayerIds.length} of {voterIds.length} voted.
            {!mayVote && " Only players who swiped vote."}
          </p>
        )}
        {status === "done" && counts && (
          <>
            <p className="font-semibold">{name(winnerId!)} wins the tie-break.</p>
            <p className="text-muted-foreground text-sm mt-1">
              {gameIds.map((id) => `${name(id)}: ${counts[id]}`).join(" · ")}
              {level && ". Still level, so the draw decided."}
            </p>
          </>
        )}
      </div>

      {status === "available" &&
        (isHost ? (
          <Button disabled={busy} onClick={() => run("start")} className={`${BIG_BUTTON} mt-3 w-full`}>
            Vote to break the tie
          </Button>
        ) : (
          <p className="text-muted-foreground text-sm mt-2">The host can start a tie-break vote.</p>
        ))}

      {status === "open" && mayVote && !voted && (
        <div className="mt-3 flex flex-col gap-2">
          {gameIds.map((id) => (
            <Button
              key={id}
              variant="outline"
              disabled={busy}
              onClick={() => run("vote", id)}
              className="h-auto min-h-12 whitespace-normal break-words rounded-xl py-2 text-base font-semibold hover:border-primary"
            >
              Vote for {name(id)}
            </Button>
          ))}
        </div>
      )}

      {status === "open" && isHost && (
        <Button variant="ghost" disabled={busy} onClick={end} className="mt-2 h-11 text-muted-foreground">
          End the tie-break now
        </Button>
      )}

      {status === "open" && confirmDialog}
    </section>
  );
}
