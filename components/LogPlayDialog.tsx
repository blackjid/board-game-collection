"use client";

import { useState, useEffect, useMemo } from "react";
import { format } from "date-fns";

import { PlayFormDialog, type PlayFormValues } from "@/components/PlayFormDialog";
import type { ExpansionOption } from "@/components/ExpansionSelector";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import type { PlayDefaults, PlayPrefill } from "@/types/play";

interface LogPlayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gameId: string;
  gameName: string;
  onPlayLogged?: () => void;
  availableExpansions?: ExpansionOption[];
  /** "Play again": the players, location and expansions of a past play */
  prefill?: PlayPrefill | null;
  /** The group session the game was picked in: its players are filled in */
  sessionCode?: string;
}

export function LogPlayDialog({
  open,
  onOpenChange,
  gameId,
  gameName,
  onPlayLogged,
  availableExpansions = [],
  prefill,
  sessionCode,
}: LogPlayDialogProps) {
  const [defaults, setDefaults] = useState<PlayDefaults | null>(null);
  const [sessionError, setSessionError] = useState<unknown>(null);

  useEffect(() => {
    if (!open) return;
    let current = true;
    const query = sessionCode ? `?sessionCode=${encodeURIComponent(sessionCode)}` : "";
    apiFetch<PlayDefaults>(`/api/plays/defaults${query}`)
      .then((data) => current && setDefaults(data))
      // Without them the form still works; only a session loses its players
      .catch((error) => current && sessionCode && setSessionError(error));
    return () => {
      current = false;
      setDefaults(null);
      setSessionError(null);
    };
  }, [open, sessionCode]);

  // "Play again" already says where
  const suggestions = useMemo(
    () => (prefill && defaults ? { ...defaults, lastLocation: null } : defaults),
    [defaults, prefill]
  );
  // One that left the collection is still listed, so that it can be unticked
  const expansions = [
    ...availableExpansions,
    ...(prefill?.expansions.filter((e) => !availableExpansions.some((a) => a.id === e.id)) ?? []),
  ];
  const alreadyLogged = !!sessionCode && !!defaults?.loggedGameIds?.includes(gameId);

  const save = async (values: PlayFormValues) => {
    await apiFetch("/api/plays", {
      method: "POST",
      body: {
        gameId,
        playedAt: values.playedAt,
        location: values.location || undefined,
        savedLocationId: values.savedLocationId || undefined,
        duration: values.duration ?? undefined,
        notes: values.notes || undefined,
        outcome: values.outcome,
        players: values.players,
        expansionIds: values.expansionIds.length > 0 ? values.expansionIds : undefined,
        sessionCode,
      },
    });
    onPlayLogged?.();
  };

  return (
    <PlayFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Log Play - ${gameName}`}
      description="Record your game session"
      submitLabel="Log Play"
      savingLabel="Logging..."
      errorFallback="Failed to log play"
      start={() => ({
        players: prefill?.players ?? [],
        playedAt: format(new Date(), "yyyy-MM-dd"),
        location: prefill?.location ?? "",
        savedLocationId: prefill?.savedLocationId ?? null,
        duration: "",
        notes: "",
        expansionIds: prefill?.expansions.map((e) => e.id) ?? [],
      })}
      onSubmit={save}
      autoDetect
      defaults={suggestions}
      blocked={alreadyLogged}
      notice={
        alreadyLogged ? (
          <p role="status" className="text-sm text-amber-600">
            This game is already logged from this session.
          </p>
        ) : (
          <ErrorNote error={sessionError} fallback="Could not load the session's players" />
        )
      }
      availableExpansions={expansions}
    />
  );
}
