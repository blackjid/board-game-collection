"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { ErrorNote } from "@/components/ErrorNote";
import { PlayerPiece } from "@/components/PlayerPiece";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { playerColor } from "@/lib/player-colors";
import { PLAYER_PIECES, type PlayerPiece as Piece } from "@/lib/player-piece";
import { cn } from "@/lib/utils";
import { SettingGroup, SettingsPage } from "../SettingsPage";

/** How the collection looks, for everyone who opens it */
export function CustomizationSection() {
  const router = useRouter();
  const [piece, setPiece] = useState<Piece | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveError, setSaveError] = useState<unknown>(null);

  const load = useCallback(
    () =>
      apiFetch<{ playerPiece: Piece }>("/api/settings")
        .then((data) => {
          setPiece(data.playerPiece);
          setLoadError(null);
        })
        .catch(setLoadError),
    []
  );
  useEffect(() => {
    void load();
  }, [load]);

  const choose = async (next: Piece) => {
    if (next === piece || saving) return;
    const before = piece;
    setPiece(next);
    setSaving(true);
    setSaveError(null);
    try {
      await apiFetch("/api/settings", { method: "PATCH", body: { playerPiece: next } });
      router.refresh(); // pages opened before have the old piece
    } catch (error) {
      setPiece(before);
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsPage title="Customization" description="How the collection looks, for everyone who opens it.">
      <ErrorNote error={loadError} fallback="Failed to load settings" onRetry={load} />
      {!piece && !loadError && (
        <p className="appear-late py-12 text-center text-muted-foreground">Loading settings...</p>
      )}
      {piece && (
        <SettingGroup
          title="Player piece"
          help="Stands beside tracked players in the plays, each in their colour. Guests have none."
          control={
            <div role="group" aria-label="Player piece" className="flex gap-2">
              {(Object.keys(PLAYER_PIECES) as Piece[]).map((value) => (
                <Button
                  key={value}
                  variant="outline"
                  aria-pressed={piece === value}
                  onClick={() => choose(value)}
                  className={cn(
                    "h-auto w-28 flex-col gap-2 rounded-xl py-3",
                    piece === value ? "border-foreground ring-1 ring-foreground" : "text-muted-foreground"
                  )}
                >
                  <span className="flex gap-1.5">
                    {[0, 1, 3].map((color) => (
                      <PlayerPiece key={color} piece={value} color={playerColor(color)} className="h-6! w-auto!" />
                    ))}
                  </span>
                  {PLAYER_PIECES[value]}
                </Button>
              ))}
            </div>
          }
        >
          <ErrorNote error={saveError} fallback="Failed to save settings" />
        </SettingGroup>
      )}
    </SettingsPage>
  );
}
