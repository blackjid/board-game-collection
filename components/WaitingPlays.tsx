"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { CloudUpload, Loader2, Pencil, Trash2 } from "lucide-react";

import { PlayFormDialog, type PlayFormValues } from "@/components/PlayFormDialog";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/useConfirm";
import { formatKey, dayKey } from "@/lib/play-day";
import { outcomeLabel } from "@/lib/play-result";
import { toastError } from "@/lib/toast-error";
import { cn } from "@/lib/utils";
import {
  dropWaitingPlay,
  editWaitingPlay,
  holdWaitingPlay,
  sendWaitingPlays,
  useWaitingPlays,
  type WaitingPlay,
} from "@/lib/waiting-plays";

function EditWaitingPlay({ play, onClose }: { play: WaitingPlay; onClose: () => void }) {
  const { values, clientId } = play;
  return (
    <PlayFormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Edit Play - ${play.gameName}`}
      description="It has not been sent yet"
      gameName={play.gameName}
      phoneTitle="Edit play, not sent yet"
      submitLabel="Save Changes"
      savingLabel="Saving..."
      errorFallback="Failed to change the play"
      start={() => ({
        ...values,
        players: values.players.map((p) => ({
          ...p,
          playerId: p.playerId ?? null,
          isGuest: !p.playerId && !p.track,
        })),
        playedAt: format(new Date(values.playedAt), "yyyy-MM-dd"),
        duration: values.duration ? String(values.duration) : "",
      })}
      resetKey={clientId}
      onSubmit={async (next: PlayFormValues) => editWaitingPlay(clientId, next)}
      availableExpansions={play.expansions}
    />
  );
}

/**
 * Plays logged here without a connection: seen, edited or dropped before they
 * are sent. With `gameId` only that game's, as rows above its other plays
 */
export function WaitingPlays({ userId, gameId }: { userId: string; gameId?: string }) {
  const router = useRouter();
  const all = useWaitingPlays(userId);
  const plays = gameId ? all.filter((play) => play.gameId === gameId) : all;
  const [editing, setEditing] = useState<WaitingPlay | null>(null);
  const [sending, setSending] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  const send = async () => {
    setSending(true);
    try {
      const { sent, error } = await sendWaitingPlays(userId, { again: true });
      if (sent) router.refresh();
      if (error) toastError(error, "Not sent yet");
    } catch (error) {
      toastError(error, "Not sent yet");
    } finally {
      setSending(false);
    }
  };

  const edit = (play: WaitingPlay | null) => {
    holdWaitingPlay(play?.clientId ?? null);
    setEditing(play);
    // It waited for the form to close. Without a connection it goes on waiting
    if (!play && navigator.onLine) void send();
  };

  const drop = async (play: WaitingPlay) => {
    const confirmed = await confirm({
      title: "Remove this play?",
      description: `The play of ${play.gameName} is only on this device. It will not be sent, and cannot be brought back.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (confirmed) dropWaitingPlay(play.clientId);
  };

  const list = (
    <ul className={cn("divide-y divide-border print:hidden", gameId && "border-b")}>
      {plays.map((play) => (
        <li key={play.clientId} className="flex items-start gap-3 py-3">
          <div className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
            <p className="font-medium">
              {!gameId && play.gameName}
              <span className={cn(!gameId && "ml-3 font-normal text-muted-foreground")}>
                {formatKey(dayKey(play.values.playedAt), { month: "short", day: "numeric" })}
              </span>
            </p>
            <p className="mt-0.5 flex flex-wrap gap-x-3.5 text-muted-foreground">
              {outcomeLabel(play.values.outcome)}
              {play.values.players.map((player, i) => (
                <span key={i} className={cn(player.isWinner && "font-semibold text-warning")}>
                  {player.name}
                  {player.score !== null && ` ${player.score}`}
                  {player.isWinner && <span className="sr-only"> (winner)</span>}
                </span>
              ))}
            </p>
            {play.refused ? (
              <p className="mt-1 text-destructive">Couldn&apos;t be sent: {play.refused}</p>
            ) : (
              gameId && (
                <p className="mt-1 flex items-center gap-1.5 text-muted-foreground">
                  <CloudUpload className="size-3.5 shrink-0" aria-hidden />
                  Waiting to be sent
                </p>
              )
            )}
          </div>
          <div className="flex shrink-0">
            <Button
              variant="ghost"
              className="size-10 md:size-9"
              aria-label={`Edit play of ${play.gameName}`}
              title="Edit play"
              onClick={() => edit(play)}
              disabled={sending}
            >
              <Pencil className="size-4" />
            </Button>
            <Button
              variant="ghost"
              className="size-10 md:size-9"
              aria-label={`Remove play of ${play.gameName}`}
              title="Remove play"
              onClick={() => void drop(play)}
              disabled={sending}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {plays.length > 0 &&
        (gameId ? (
          list
        ) : (
          <section aria-labelledby="waiting-plays" className="mb-8 print:hidden">
            <div className="flex min-h-10 items-center gap-3">
              <h2 id="waiting-plays" className="flex-1 text-base font-semibold">
                Waiting to be sent
              </h2>
              <Button variant="outline" size="sm" className="max-md:h-10" onClick={send} disabled={sending}>
                {sending ? <Loader2 className="size-4 animate-spin" /> : <CloudUpload className="size-4" />}
                Send now
              </Button>
            </div>
            {list}
          </section>
        ))}
      {editing && <EditWaitingPlay play={editing} onClose={() => edit(null)} />}
      {confirmDialog}
    </>
  );
}
