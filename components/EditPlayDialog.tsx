"use client";

import { format } from "date-fns";

import { PlayFormDialog, type PlayFormValues } from "@/components/PlayFormDialog";
import type { ExpansionOption } from "@/components/ExpansionSelector";
import { apiFetch } from "@/lib/api-client";
import type { GamePlayData } from "@/types/play";

interface EditPlayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  play: GamePlayData;
  onPlayUpdated?: () => void;
  availableExpansions?: ExpansionOption[];
}

export function EditPlayDialog({
  open,
  onOpenChange,
  play,
  onPlayUpdated,
  availableExpansions,
}: EditPlayDialogProps) {
  const save = async (values: PlayFormValues) => {
    await apiFetch(`/api/plays/${play.id}`, {
      method: "PATCH",
      body: {
        playedAt: values.playedAt,
        location: values.location || null,
        savedLocationId: values.savedLocationId,
        duration: values.duration,
        notes: values.notes || null,
        outcome: values.outcome,
        players: values.players,
        expansionIds: values.expansionIds,
      },
    });
    onPlayUpdated?.();
  };

  return (
    <PlayFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Edit play - ${play.game?.name || "Game"}`}
      description="Update your game session details"
      gameName={play.game?.name || "Game"}
      gameImage={play.game?.thumbnail}
      phoneTitle="Edit play"
      submitLabel="Save changes"
      savingLabel="Saving..."
      errorFallback="Failed to update play"
      start={() => ({
        // Players without a playerId are guests
        players: play.players.map((p) => ({
          name: p.name,
          playerId: p.playerId ?? null,
          isGuest: !p.playerId,
          isWinner: p.isWinner,
          score: p.score,
          team: p.team,
          label: p.label,
        })),
        outcome: play.outcome,
        playedAt: format(new Date(play.playedAt), "yyyy-MM-dd"),
        location: play.location || "",
        savedLocationId: play.savedLocationId || null,
        duration: play.duration ? String(play.duration) : "",
        notes: play.notes || "",
        expansionIds: play.expansionsUsed?.map((e) => e.id) || [],
      })}
      resetKey={play}
      onSubmit={save}
      availableExpansions={availableExpansions}
    />
  );
}
