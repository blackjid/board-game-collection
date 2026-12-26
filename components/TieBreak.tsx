"use client";

import { useRef, useState } from "react";
import { useConfirm } from "./useConfirm";
import type { TieBreakInfo } from "@/lib/pick-sessions";

export type TieBreakAction = "start" | "vote" | "end";

const PRIMARY =
  "bg-amber-500 hover:bg-amber-400 text-black px-6 py-3 rounded-full font-bold disabled:opacity-50";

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
  const name = (id: string) => games.find((g) => g.id === id)?.name ?? "Unknown Game";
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
      className="mb-6 rounded-2xl border border-stone-700 bg-stone-900 p-4 text-center"
    >
      <div ref={statusText} tabIndex={-1} aria-live="polite">
        {status === "available" && (
          <p className="text-stone-300">
            {gameIds.length} games are tied for first: {gameIds.map(name).join(", ")}.
          </p>
        )}
        {status === "open" && (
          <p className="text-stone-300">
            {voted ? "Vote sent. Waiting for the others." : "Tie-break: one vote each."}{" "}
            {votedPlayerIds.length} of {voterIds.length} voted.
            {!mayVote && " Only players who swiped vote."}
          </p>
        )}
        {status === "done" && counts && (
          <>
            <p className="font-bold text-white">{name(winnerId!)} wins the tie-break.</p>
            <p className="text-stone-400 text-sm mt-1">
              {gameIds.map((id) => `${name(id)}: ${counts[id]}`).join(" · ")}
              {level && ". Still level, so the draw decided."}
            </p>
          </>
        )}
      </div>

      {status === "available" &&
        (isHost ? (
          <button type="button" disabled={busy} onClick={() => run("start")} className={`${PRIMARY} mt-3`}>
            Vote to break the tie
          </button>
        ) : (
          <p className="text-stone-400 text-sm mt-2">The host can start a tie-break vote.</p>
        ))}

      {status === "open" && mayVote && !voted && (
        <div className="mt-3 flex flex-col gap-2">
          {gameIds.map((id) => (
            <button
              key={id}
              type="button"
              disabled={busy}
              onClick={() => run("vote", id)}
              className="rounded-xl bg-white/10 hover:bg-amber-500 hover:text-black px-4 py-3 font-bold text-white break-words disabled:opacity-50"
            >
              Vote for {name(id)}
            </button>
          ))}
        </div>
      )}

      {status === "open" && isHost && (
        <button
          type="button"
          disabled={busy}
          onClick={end}
          className="mt-3 text-stone-400 hover:text-white text-sm underline"
        >
          End the tie-break now
        </button>
      )}

      {status === "open" && confirmDialog}
    </section>
  );
}
