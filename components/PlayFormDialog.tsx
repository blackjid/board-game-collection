"use client";

import { useState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { Loader2, Trophy, X, Plus, UserX, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PlayerInput } from "@/components/PlayerInput";
import { LocationInput } from "@/components/LocationInput";
import { ExpansionSelector, type ExpansionOption } from "@/components/ExpansionSelector";
import { ErrorNote } from "@/components/ErrorNote";
import { playerNameKey } from "@/lib/player-name";
import type { PlayDefaults, PrefillPlayer } from "@/types/play";

// ============================================================================
// Types
// ============================================================================

export type PlayerRow = PrefillPlayer & { id: string; isWinner: boolean };

/** What the form starts with */
export interface PlayFormStart {
  players: (PrefillPlayer & { isWinner?: boolean })[];
  playedAt: string; // yyyy-MM-dd
  location: string;
  savedLocationId: string | null;
  duration: string;
  notes: string;
  expansionIds: string[];
}

/** What the form ends with, checked */
export interface PlayFormValues {
  playedAt: string;
  location: string;
  savedLocationId: string | null;
  duration: number | null;
  notes: string;
  players: { name: string; playerId: string | undefined; isWinner: boolean; track: boolean }[];
  expansionIds: string[];
}

interface PlayFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submitLabel: string;
  savingLabel: string;
  errorFallback: string;
  /** Read when the dialog opens, and again when `resetKey` changes */
  start: () => PlayFormStart;
  resetKey?: unknown;
  onSubmit: (values: PlayFormValues) => Promise<void>;
  /** Fill in a nearby saved location. Only for new plays, never when editing. */
  autoDetect?: boolean;
  /** Arrives after opening; never replaces what the user has entered */
  defaults?: PlayDefaults | null;
  /** Shown above the form */
  notice?: ReactNode;
  blocked?: boolean;
  availableExpansions?: ExpansionOption[];
}

const emptyRow = (id: string): PlayerRow => ({
  id,
  name: "",
  playerId: null,
  isGuest: false,
  isWinner: false,
});

const isUntouched = (rows: PlayerRow[]) => rows.length === 1 && !rows[0].name.trim();

const samePlayer = (a: PrefillPlayer, b: PrefillPlayer) =>
  a.playerId && b.playerId
    ? a.playerId === b.playerId
    : playerNameKey(a.name) === playerNameKey(b.name);

/**
 * The entered rows plus the players not among them; only empty rows go. Each
 * row accounts for one player, so two namesakes are not both taken for one.
 */
function addMissing(rows: PlayerRow[], players: PlayerRow[]) {
  const entered = rows.filter((row) => row.name.trim());
  const unclaimed = [...entered];
  const missing = players.filter((player) => {
    const at = unclaimed.findIndex((row) => samePlayer(row, player));
    if (at >= 0) unclaimed.splice(at, 1);
    return at < 0;
  });
  return [...entered, ...missing];
}

// ============================================================================
// Play form, shared by Log Play and Edit Play
// ============================================================================

export function PlayFormDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  savingLabel,
  errorFallback,
  start,
  resetKey,
  onSubmit,
  autoDetect = false,
  defaults,
  notice,
  blocked = false,
  availableExpansions = [],
}: PlayFormDialogProps) {
  const [players, setPlayers] = useState<PlayerRow[]>([emptyRow("0")]);
  const [playedAt, setPlayedAt] = useState("");
  const [location, setLocation] = useState("");
  const [savedLocationId, setSavedLocationId] = useState<string | null>(null);
  const [locationIsDefault, setLocationIsDefault] = useState(false);
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [selectedExpansionIds, setSelectedExpansionIds] = useState<string[]>([]);
  const lastRowId = useRef(0);
  // A location that was prefilled, chosen or cleared is not defaulted again
  const locationSettled = useRef(false);

  const toRow = (player: PlayFormStart["players"][number]): PlayerRow => ({
    ...player,
    id: String(++lastRowId.current),
    isWinner: player.isWinner ?? false,
  });
  const newRow = () => emptyRow(String(++lastRowId.current));

  // Reset the form when the dialog opens
  useEffect(() => {
    if (!open) return;
    const initial = start();
    setPlayers(initial.players.length > 0 ? initial.players.map(toRow) : [newRow()]);
    setPlayedAt(initial.playedAt);
    setLocation(initial.location);
    setSavedLocationId(initial.savedLocationId);
    setLocationIsDefault(false);
    locationSettled.current = !!initial.location;
    setDuration(initial.duration);
    setNotes(initial.notes);
    setSelectedExpansionIds(initial.expansionIds);
    setError(null);
  }, [open, resetKey]);

  useEffect(() => {
    if (!open || !defaults) return;
    if (defaults.sessionPlayers?.length) {
      const rows = defaults.sessionPlayers.map(toRow);
      // Somebody typed before the answer came stays
      setPlayers((prev) => addMissing(prev, rows));
    }
    if (defaults.lastLocation && !locationSettled.current) {
      locationSettled.current = true;
      setLocation(defaults.lastLocation.location);
      setSavedLocationId(defaults.lastLocation.savedLocationId);
      setLocationIsDefault(true);
    }
  }, [open, defaults]);

  const addPlayer = (player?: PrefillPlayer) => {
    const row = player ? toRow(player) : newRow();
    setPlayers((prev) => (player && isUntouched(prev) ? [row] : [...prev, row]));
  };

  const removePlayer = (id: string) => {
    if (players.length > 1) {
      setPlayers(players.filter((p) => p.id !== id));
    }
  };

  const updatePlayer = (id: string, updates: Partial<PlayerRow>) => {
    setPlayers(players.map((p) => (p.id === id ? { ...p, ...updates } : p)));
  };

  const validPlayers = players.filter((p) => p.name.trim() !== "");
  const canSubmit = validPlayers.length > 0 && !saving && !blocked;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // The location's own dialog is portaled, but its events bubble through here
    if (event.target !== event.currentTarget || saving || blocked) return;
    // Validation
    if (validPlayers.length === 0) {
      setError("Please add at least one player");
      return;
    }
    const unclear = validPlayers.find((p) => p.choices);
    if (unclear) {
      setError(`Choose who "${unclear.name}" is`);
      return;
    }
    // Without one the server would take "now", which in UTC can be another day
    if (!playedAt) {
      setError("Please choose a date");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        playedAt: new Date(playedAt + "T12:00:00").toISOString(),
        location: location.trim(),
        savedLocationId,
        duration: duration ? parseInt(duration, 10) : null,
        notes: notes.trim(),
        // The server finds or creates tracked players as part of the save
        players: validPlayers.map((p) => ({
          name: p.name.trim(),
          playerId: p.playerId || undefined,
          isWinner: p.isWinner,
          track: !p.playerId && !p.isGuest,
        })),
        expansionIds: selectedExpansionIds,
      });
      onOpenChange(false);
    } catch (error) {
      setError(error);
    } finally {
      setSaving(false);
    }
  };

  const listed = new Set(players.map((p) => p.playerId));
  const chips = defaults?.recentPlayers?.filter((p) => !listed.has(p.playerId)) ?? [];
  const lastGroup = defaults?.lastGroup ?? [];

  return (
    <Dialog
      open={open}
      // Closing mid-save would lose the outcome and write into the next form
      onOpenChange={(next) => !saving && onOpenChange(next)}
    >
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {notice}

        <form onSubmit={handleSubmit} noValidate className="contents">
          <div className="space-y-6 py-4">
            {/* Expansions Used - first after game title */}
            {availableExpansions.length > 0 && (
              <div className="space-y-2">
                <ExpansionSelector
                  availableExpansions={availableExpansions}
                  selectedIds={selectedExpansionIds}
                  onChange={setSelectedExpansionIds}
                  defaultOpen={true}
                />
              </div>
            )}

            {/* Players */}
            <div className="space-y-3">
              <Label className="text-base">Players *</Label>
              {(lastGroup.length > 0 || chips.length > 0) && (
                <div className="flex flex-wrap gap-2">
                  {lastGroup.length > 0 && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="rounded-full"
                      title={lastGroup.map((p) => p.label ?? p.name).join(", ")}
                      onClick={() => {
                      const group = lastGroup.map(toRow);
                      setPlayers((prev) => addMissing(prev, group));
                    }}
                    >
                      <Users className="size-4" />
                      Same group as last time
                    </Button>
                  )}
                  {chips.map((player) => (
                    <Button
                      key={player.playerId}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={() => addPlayer(player)}
                    >
                      <Plus className="size-3" />
                      {player.label ?? player.name}
                    </Button>
                  ))}
                </div>
              )}
              <div className="space-y-2">
                {players.map((player, index) => (
                  <div
                    key={player.id}
                    className={`flex flex-wrap items-center gap-2 p-3 rounded-lg border bg-muted/30 ${
                      player.choices ? "border-amber-600" : "border-border"
                    }`}
                  >
                    <PlayerInput
                      value={player.name}
                      playerId={player.playerId}
                      isGuest={player.isGuest}
                      label={player.label}
                      onChange={(name, playerId, isGuest) =>
                        updatePlayer(player.id, { name, playerId, isGuest, label: undefined, choices: undefined })
                      }
                      placeholder={`Player ${index + 1} name`}
                      className="flex-1 min-w-0"
                    />

                    {/* Winner toggle */}
                    <button
                      type="button"
                      onClick={() => updatePlayer(player.id, { isWinner: !player.isWinner })}
                      className={`p-2 rounded-md transition-colors ${
                        player.isWinner
                          ? "bg-primary text-primary-foreground"
                          : "bg-background hover:bg-accent"
                      }`}
                      aria-pressed={player.isWinner}
                      aria-label={`${player.name || `Player ${index + 1}`} won`}
                      title={player.isWinner ? "Winner" : "Mark as winner"}
                    >
                      <Trophy className="size-4" />
                    </button>

                    {/* Guest toggle - only show for players without a linked Player entity */}
                    {!player.playerId && (
                      <button
                        type="button"
                        onClick={() => updatePlayer(player.id, { isGuest: !player.isGuest, choices: undefined })}
                        className={`p-2 rounded-md transition-colors ${
                          player.isGuest
                            ? "bg-stone-600 text-white"
                            : "bg-background hover:bg-accent"
                        }`}
                        aria-pressed={player.isGuest}
                        aria-label={`${player.name || `Player ${index + 1}`} is a guest`}
                        title={player.isGuest ? "Guest (not tracked)" : "Mark as guest"}
                      >
                        <UserX className="size-4" />
                      </button>
                    )}

                    {/* Remove button */}
                    <button
                      type="button"
                      onClick={() => removePlayer(player.id)}
                      disabled={players.length === 1}
                      className="p-2 rounded-md bg-background hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      aria-label={`Remove ${player.name || `player ${index + 1}`}`}
                      title="Remove player"
                    >
                      <X className="size-4" />
                    </button>

                    {player.choices && (
                      <div className="flex w-full flex-wrap items-center gap-2 text-sm">
                        <span className="text-warning">Which {player.name}?</span>
                        {player.choices.map((choice) => (
                          <Button
                            key={choice.playerId}
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updatePlayer(player.id, {
                                name: choice.name,
                                playerId: choice.playerId,
                                label: choice.label,
                                isGuest: false,
                                choices: undefined,
                              })
                            }
                          >
                            {choice.label} · {choice.plays} {choice.plays === 1 ? "play" : "plays"}
                          </Button>
                        ))}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => updatePlayer(player.id, { isGuest: true, choices: undefined })}
                        >
                          A guest
                        </Button>
                      </div>
                    )}
                  </div>
                ))}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => addPlayer()}
                  className="w-full"
                >
                  <Plus className="size-4 mr-2" />
                  Add Player
                </Button>
              </div>
            </div>

            {/* Date */}
            <div className="space-y-2">
              <Label htmlFor="played-at">Date</Label>
              <Input
                id="played-at"
                type="date"
                value={playedAt}
                onChange={(e) => setPlayedAt(e.target.value)}
                max={new Date().toLocaleDateString("en-CA")} // YYYY-MM-DD, local
              />
            </div>

            {/* Location */}
            <div className="space-y-2">
              <Label>Location (optional)</Label>
              <LocationInput
                autoDetect={autoDetect}
                replaceable={locationIsDefault}
                value={location}
                savedLocationId={savedLocationId}
                onChange={(name, locId) => {
                  locationSettled.current = true;
                  setLocationIsDefault(false);
                  setLocation(name);
                  setSavedLocationId(locId ?? null);
                }}
              />
            </div>

            {/* Duration */}
            <div className="space-y-2">
              <Label htmlFor="duration">Duration (optional)</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="duration"
                  type="number"
                  min="1"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="90"
                  className="flex-1"
                />
                <span className="text-sm text-muted-foreground">minutes</span>
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label htmlFor="notes">Notes (optional)</Label>
              <Input
                id="notes"
                maxLength={5000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Great game! Close finish..."
              />
            </div>
          </div>

          <ErrorNote error={error} fallback={errorFallback} />

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {saving ? (
                <>
                  <Loader2 className="size-4 mr-2 animate-spin" />
                  {savingLabel}
                </>
              ) : (
                submitLabel
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
