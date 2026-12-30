"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { Loader2, Trophy, X, Plus, UserX, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogBody,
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
import { PlayResultFields, type ResultType } from "@/components/PlayResultFields";
import {
  PHONE_ROW_FIELD,
  PhoneDetails,
  PhonePlayers,
  PhoneResult,
  PhoneRow,
  playSummary,
} from "@/components/PlayFormPhone";
import { useConfirm } from "@/components/useConfirm";
import { WhichPlayer } from "@/components/WhichPlayer";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { useResetOnOpen } from "@/lib/hooks";
import { playerNameKey } from "@/lib/player-name";
import { applyOutcome, isCoop, parseScore, suggestWinners, type PlayOutcome } from "@/lib/play-result";
import type { PlayDefaults, PrefillPlayer } from "@/types/play";

// ============================================================================
// Types
// ============================================================================

export type PlayerRow = PrefillPlayer & {
  id: string;
  isWinner: boolean;
  score: string; // as typed
  team: string;
};

/** What the form starts with */
export interface PlayFormStart {
  players: (PrefillPlayer & { isWinner?: boolean; score?: number | null; team?: string | null })[];
  outcome?: PlayOutcome;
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
  outcome: PlayOutcome;
  players: {
    name: string;
    playerId: string | undefined;
    isWinner: boolean;
    score: number | null;
    team: string | null;
    track: boolean;
  }[];
  expansionIds: string[];
}

interface PlayFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  gameName: string;
  gameImage?: string | null;
  /** On a phone, over the game's name */
  phoneTitle: string;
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

// The place's own button and pin, without a frame
const PHONE_PLACE =
  "min-w-0 flex-1 gap-0 [&>button]:border-0 [&>button]:bg-transparent dark:[&>button]:bg-transparent [&>button]:shadow-none [&>button:first-child]:justify-end";

const emptyRow = (id: string): PlayerRow => ({
  id,
  name: "",
  playerId: null,
  isGuest: false,
  isWinner: false,
  score: "",
  team: "",
});

/** A row id that none of `rows` has */
const nextId = (rows: PlayerRow[]) => Math.max(0, ...rows.map((row) => Number(row.id))) + 1;

/** New rows for `players`, to go with or after `rows` */
const toRows = (players: PlayFormStart["players"], rows: PlayerRow[] = []): PlayerRow[] =>
  players.map((player, i) => ({
    ...player,
    id: String(nextId(rows) + i),
    isWinner: player.isWinner ?? false,
    score: player.score?.toString() ?? "",
    team: player.team ?? "",
  }));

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
  gameName,
  gameImage,
  phoneTitle,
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
  const [players, setPlayers] = useState<PlayerRow[]>([emptyRow("1")]);
  const [playedAt, setPlayedAt] = useState("");
  // `isDefault`: filled in for the user. `settled`: prefilled, chosen or
  // cleared, so not to be defaulted (again)
  const [place, setPlace] = useState({
    location: "",
    savedLocationId: null as string | null,
    isDefault: false,
    settled: false,
  });
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [selectedExpansionIds, setSelectedExpansionIds] = useState<string[]>([]);
  // `handPicked`: the user's winners, which the scores never overwrite
  const [result, setResult] = useState({
    open: false,
    type: "competitive" as ResultType,
    coopWon: null as boolean | null,
    lowestWins: false,
    handPicked: false,
  });
  const updateResult = (updates: Partial<typeof result>) =>
    setResult((prev) => ({ ...prev, ...updates }));
  const { location, savedLocationId } = place;
  const phone = useIsMobile();
  // Whether closing would lose something
  const [touched, setTouched] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Reset the form when the dialog opens
  useResetOnOpen(open, resetKey, () => {
    const initial = start();
    const outcome = initial.outcome ?? null;
    // Everybody or nobody won a co-op play: not winners picked by hand, so they
    // must not stay if the play is changed to another result type
    const initialPlayers = isCoop(outcome)
      ? initial.players.map((p) => ({ ...p, isWinner: false }))
      : initial.players;
    setPlayers(initialPlayers.length > 0 ? toRows(initialPlayers) : [emptyRow("1")]);
    setPlayedAt(initial.playedAt);
    setPlace({
      location: initial.location,
      savedLocationId: initial.savedLocationId,
      isDefault: false,
      settled: !!initial.location,
    });
    setDuration(initial.duration);
    setNotes(initial.notes);
    setSelectedExpansionIds(initial.expansionIds);
    const scored = initial.players.some((p) => p.score != null);
    setResult({
      open: !!outcome || scored,
      type: outcome === "team" ? "team" : isCoop(outcome) ? "coop" : "competitive",
      coopWon: isCoop(outcome) ? outcome === "coop_won" : null,
      lowestWins: false,
      handPicked: !isCoop(outcome) && (scored || initialPlayers.some((p) => p.isWinner)),
    });
    setError(null);
    setTouched(false);
  });

  // Defaults apply when they arrive (after the reset above, if both at once)
  useResetOnOpen(open && !!defaults, defaults, () => {
    const { sessionPlayers, lastLocation } = defaults!;
    if (sessionPlayers?.length) {
      // Somebody typed before the answer came stays
      setPlayers((prev) => addMissing(prev, toRows(sessionPlayers, prev)));
    }
    if (lastLocation) {
      setPlace((prev) =>
        prev.settled
          ? prev
          : {
              location: lastLocation.location,
              savedLocationId: lastLocation.savedLocationId,
              isDefault: true,
              settled: true,
            }
      );
    }
  });

  const addPlayer = (player?: PrefillPlayer) => {
    setPlayers((prev) => {
      if (!player) return [...prev, emptyRow(String(nextId(prev)))];
      const [row] = toRows([player], prev);
      return isUntouched(prev) ? [row] : [...prev, row];
    });
  };

  const removePlayer = (id: string) => {
    const left = players.filter((p) => p.id !== id);
    setPlayers(left.length > 0 ? left : [emptyRow("1")]);
  };

  const updatePlayer = (id: string, updates: Partial<PlayerRow>) => {
    setPlayers(players.map((p) => (p.id === id ? { ...p, ...updates } : p)));
  };

  const teams = result.type === "team";
  const coop = result.type === "coop";
  const outcome: PlayOutcome = teams
    ? "team"
    : coop && result.coopWon !== null
      ? result.coopWon ? "coop_won" : "coop_lost"
      : null;
  const suggestion = coop
    ? null
    : suggestWinners(
        players
          .filter((p) => p.name.trim())
          .map((p) => ({ id: p.id, score: parseScore(p.score), team: p.team })),
        { lowestWins: result.lowestWins, teams }
      );
  const following = !result.handPicked;
  // The rows with the winners that will be saved
  const shown = applyOutcome(
    outcome,
    following && suggestion
      ? players.map((p) => ({ ...p, isWinner: suggestion.has(p.id) }))
      : players
  );

  /** Marks a winner by hand: in team play, the whole team */
  const toggleWinner = (row: PlayerRow) => {
    const isWinner = !row.isWinner;
    setPlayers(
      shown.map((p) =>
        p.id === row.id || (teams && row.team && p.team === row.team) ? { ...p, isWinner } : p
      )
    );
    updateResult({ handPicked: true });
  };

  const updateResultPlayer = (id: string, updates: { score?: string; team?: string }) => {
    // Who leaves a team that won leaves the win there; a winner picked before the
    // teams were takes it along. The new team's win is added by applyOutcome.
    const team = updates.team && players.find((p) => p.id === id)?.team;
    const staysBehind =
      team && players.some((p) => p.id !== id && p.isWinner && p.team === team);
    updatePlayer(id, staysBehind ? { ...updates, isWinner: false } : updates);
  };

  const validPlayers = shown.filter((p) => p.name.trim() !== "");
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
    const fail = (message: string) => {
      updateResult({ open: true });
      setError(message);
    };
    if (coop && result.coopWon === null) return fail("Choose whether you won or lost");
    const badScore = validPlayers.find((p) => Number.isNaN(parseScore(p.score)));
    if (badScore) return fail(`The score of "${badScore.name}" is not a number`);
    if (teams && validPlayers.some((p) => !p.team)) return fail("Choose a team for every player");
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
        outcome,
        players: validPlayers.map((p) => ({
          name: p.name.trim(),
          playerId: p.playerId || undefined,
          isWinner: p.isWinner,
          score: parseScore(p.score),
          team: teams ? p.team : null,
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
  const resultFields = {
    type: result.type,
    onTypeChange: (type: ResultType) => updateResult({ type }),
    coopWon: result.coopWon,
    onCoopWonChange: (coopWon: boolean) => updateResult({ coopWon }),
    players: validPlayers.map((p) => ({ ...p, name: p.label ?? p.name })),
    onPlayerChange: updateResultPlayer,
    lowestWins: result.lowestWins,
    onLowestWinsChange: (lowestWins: boolean) => updateResult({ lowestWins }),
    suggested:
      suggestion && players.filter((p) => suggestion.has(p.id)).map((p) => p.label ?? p.name.trim()),
    following,
    matches: !!suggestion && shown.every((p) => p.isWinner === suggestion.has(p.id)),
    onUseScores: () => updateResult({ handPicked: false }),
  };

  const locationField = (
    <LocationInput
      autoDetect={autoDetect}
      replaceable={place.isDefault}
      value={location}
      savedLocationId={savedLocationId}
      onChange={(name, locId) =>
        setPlace({
          location: name,
          savedLocationId: locId ?? null,
          isDefault: false,
          settled: true,
        })
      }
      className={phone ? PHONE_PLACE : undefined}
    />
  );
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local

  const phoneForm = (
    <form onSubmit={handleSubmit} onChange={() => setTouched(true)} noValidate>
      <DialogBody className="gap-7!">
        {notice}
        <PhonePlayers
          players={validPlayers}
          recent={defaults?.recentPlayers ?? []}
          lastGroup={lastGroup}
          onAdd={(player) => {
            setTouched(true);
            if (!player.playerId || !listed.has(player.playerId)) addPlayer(player);
          }}
          onAddGroup={() => {
            setTouched(true);
            setPlayers((prev) => addMissing(prev, toRows(lastGroup, prev)));
          }}
          onRemove={(id) => {
            setTouched(true);
            removePlayer(id);
          }}
          onUpdate={updatePlayer}
        />
        {validPlayers.length > 0 && (
          <PhoneResult
            {...resultFields}
            onToggleWinner={(id) => {
              setTouched(true);
              toggleWinner(shown.find((p) => p.id === id)!);
            }}
          />
        )}
        <PhoneDetails>
          <PhoneRow label="Date" htmlFor="played-at">
            <Input
              id="played-at"
              type="date"
              value={playedAt}
              onChange={(e) => setPlayedAt(e.target.value)}
              max={today}
              className={cn(PHONE_ROW_FIELD, "ml-auto w-auto flex-none")}
            />
          </PhoneRow>
          <PhoneRow label="Place">{locationField}</PhoneRow>
          <PhoneRow label="Minutes" htmlFor="duration">
            <Input
              id="duration"
              type="number"
              inputMode="numeric"
              min="1"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="Add"
              className={PHONE_ROW_FIELD}
            />
          </PhoneRow>
          <PhoneRow label="Notes" htmlFor="notes">
            <Input
              id="notes"
              maxLength={5000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add"
              className={PHONE_ROW_FIELD}
            />
          </PhoneRow>
          {availableExpansions.length > 0 && (
            <div className="pb-1">
              <ExpansionSelector
                availableExpansions={availableExpansions}
                selectedIds={selectedExpansionIds}
                onChange={(ids) => {
                  setTouched(true);
                  setSelectedExpansionIds(ids);
                }}
              />
            </div>
          )}
        </PhoneDetails>
      </DialogBody>

      <DialogFooter>
        <div className="flex w-full min-w-0 flex-col gap-2">
          <ErrorNote error={error} fallback={errorFallback} />
          <p className="truncate text-center text-[13px] text-muted-foreground">
            {playSummary(validPlayers, result.type, result.coopWon)}
          </p>
          <div className="flex">
            <Button type="submit" disabled={!canSubmit}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {saving ? savingLabel : submitLabel}
            </Button>
          </div>
        </div>
      </DialogFooter>
    </form>
  );

  const close = async (next: boolean) => {
    // Closing mid-save would lose the outcome and write into the next form
    if (saving) return;
    if (
      !next &&
      phone &&
      touched &&
      !(await confirm({
        title: "Discard what you entered?",
        description: `Nothing is saved for ${gameName}.`,
        confirmLabel: "Discard",
        destructive: true,
      }))
    )
      return;
    onOpenChange(next);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => void close(next)}
    >
      <DialogContent fullOnPhone className="sm:max-w-2xl max-h-[90vh] overflow-y-auto" initialFocus={phone ? titleRef : undefined}>
        {phone ? (
          <DialogHeader className="flex-row! items-center gap-3! justify-start!">
            {gameImage && (
              <span className="relative size-9 shrink-0 overflow-hidden rounded-lg">
                <Image src={gameImage} alt="" fill sizes="36px" className="object-cover" />
              </span>
            )}
            <div className="min-w-0">
              <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none!">
                {phoneTitle}
              </DialogTitle>
              <DialogDescription className="truncate">{gameName}</DialogDescription>
            </div>
          </DialogHeader>
        ) : (
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
        )}

        {!phone && notice}

        {phone ? phoneForm : (
        <form onSubmit={handleSubmit} noValidate className="contents">
          <div className="min-w-0 space-y-6 py-4">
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
                        setPlayers((prev) => addMissing(prev, toRows(lastGroup, prev)));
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
                {shown.map((player, index) => (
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
                      exclude={players.map((p) => p.playerId)}
                      onChange={(name, playerId, isGuest) =>
                        updatePlayer(player.id, { name, playerId, isGuest, label: undefined, choices: undefined })
                      }
                      placeholder={`Player ${index + 1} name`}
                      className="flex-1 min-w-0"
                    />

                    {/* Winner toggle: co-op is won or lost by all */}
                    {!coop && (
                      <button
                        type="button"
                        onClick={() => toggleWinner(player)}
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
                    )}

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

                    <WhichPlayer player={player} onChoose={(updates) => updatePlayer(player.id, updates)} />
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
                  Add player
                </Button>
              </div>
            </div>

            <PlayResultFields
              open={result.open}
              onToggle={() => updateResult({ open: !result.open })}
              {...resultFields}
            />

            {/* Date */}
            <div className="space-y-2">
              <Label htmlFor="played-at">Date</Label>
              <Input
                id="played-at"
                type="date"
                value={playedAt}
                onChange={(e) => setPlayedAt(e.target.value)}
                max={today}
              />
            </div>

            {/* Location */}
            <div className="space-y-2">
              <Label>Location <span className="font-normal text-muted-foreground">(optional)</span></Label>
              {locationField}
            </div>

            {/* Duration */}
            <div className="space-y-2">
              <Label htmlFor="duration">Duration <span className="font-normal text-muted-foreground">(optional)</span></Label>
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
              <Label htmlFor="notes">Notes <span className="font-normal text-muted-foreground">(optional)</span></Label>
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
        )}
        {confirmDialog}
      </DialogContent>
    </Dialog>
  );
}
