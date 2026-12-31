"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LocationInput } from "@/components/LocationInput";
import { ExpansionSelector, type ExpansionOption } from "@/components/ExpansionSelector";
import { ErrorNote } from "@/components/ErrorNote";
import {
  DetailRow,
  DetailRows,
  playSummary,
  ResultFields,
  ROW_FIELD,
  WhoPlayed,
  type ResultType,
} from "@/components/PlayFormParts";
import { useConfirm } from "@/components/useConfirm";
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
  /** Over the game's name */
  title: string;
  gameName: string;
  gameImage?: string | null;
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
const ROW_PLACE =
  "min-w-0 flex-1 gap-0 [&>button]:border-0 [&>button]:bg-transparent dark:[&>button]:bg-transparent [&>button]:shadow-none [&>button:first-child]:justify-end";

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

const samePlayer = (a: PrefillPlayer, b: PrefillPlayer) =>
  a.playerId && b.playerId
    ? a.playerId === b.playerId
    : playerNameKey(a.name) === playerNameKey(b.name);

/**
 * The rows plus the players not among them. Each row accounts for one player,
 * so two namesakes are not both taken for one.
 */
function addMissing(rows: PlayerRow[], players: PlayerRow[]) {
  const unclaimed = [...rows];
  const missing = players.filter((player) => {
    const at = unclaimed.findIndex((row) => samePlayer(row, player));
    if (at >= 0) unclaimed.splice(at, 1);
    return at < 0;
  });
  return [...rows, ...missing];
}

// ============================================================================
// Play form, shared by Log play and Edit play
// ============================================================================

export function PlayFormDialog({
  open,
  onOpenChange,
  title,
  gameName,
  gameImage,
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
  const [players, setPlayers] = useState<PlayerRow[]>([]);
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
    type: "competitive" as ResultType,
    coopWon: null as boolean | null,
    lowestWins: false,
    handPicked: false,
  });
  const updateResult = (updates: Partial<typeof result>) =>
    setResult((prev) => ({ ...prev, ...updates }));
  const { location, savedLocationId } = place;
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
    setPlayers(toRows(initialPlayers.filter((p) => p.name.trim())));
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

  const addPlayer = (player: PrefillPlayer) =>
    setPlayers((prev) => [...prev, ...toRows([player], prev)]);

  const removePlayer = (id: string) => setPlayers(players.filter((p) => p.id !== id));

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
        players.map((p) => ({ id: p.id, score: parseScore(p.score), team: p.team })),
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

  const canSubmit = players.length > 0 && !saving && !blocked;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // The location's own dialog is portaled, but its events bubble through here
    if (event.target !== event.currentTarget || saving || blocked) return;
    // Validation
    if (players.length === 0) {
      setError("Please add at least one player");
      return;
    }
    const unclear = shown.find((p) => p.choices);
    if (unclear) {
      setError(`Choose who "${unclear.name}" is`);
      return;
    }
    if (coop && result.coopWon === null) return setError("Choose whether you won or lost");
    const badScore = shown.find((p) => Number.isNaN(parseScore(p.score)));
    if (badScore) return setError(`The score of "${badScore.name}" is not a number`);
    if (teams && shown.some((p) => !p.team)) return setError("Choose a team for every player");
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
        players: shown.map((p) => ({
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
  const lastGroup = defaults?.lastGroup ?? [];
  const resultFields = {
    type: result.type,
    onTypeChange: (type: ResultType) => updateResult({ type }),
    coopWon: result.coopWon,
    onCoopWonChange: (coopWon: boolean) => updateResult({ coopWon }),
    players: shown.map((p) => ({ ...p, name: p.label ?? p.name })),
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
      className={ROW_PLACE}
    />
  );
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local

  const close = async (next: boolean) => {
    // Closing mid-save would lose the outcome and write into the next form
    if (saving) return;
    if (
      !next &&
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

  const form = (
    <form onSubmit={handleSubmit} onChange={() => setTouched(true)} noValidate className="md:flex md:min-h-0 md:flex-col">
      <DialogBody className="gap-7! md:flex md:min-h-0 md:flex-col md:overflow-y-auto md:px-6 md:py-5">
        {notice}
        <WhoPlayed
          players={shown}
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
        {shown.length > 0 && (
          <ResultFields
            {...resultFields}
            onToggleWinner={(id) => {
              setTouched(true);
              toggleWinner(shown.find((p) => p.id === id)!);
            }}
          />
        )}
        <DetailRows>
          <DetailRow label="Date" htmlFor="played-at">
            <Input
              id="played-at"
              type="date"
              value={playedAt}
              onChange={(e) => setPlayedAt(e.target.value)}
              max={today}
              className={cn(ROW_FIELD, "ml-auto w-auto flex-none")}
            />
          </DetailRow>
          <DetailRow label="Place">{locationField}</DetailRow>
          <DetailRow label="Minutes" htmlFor="duration">
            <Input
              id="duration"
              type="number"
              inputMode="numeric"
              min="1"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="Add"
              // Its arrows would push the value out of line
              className={cn(ROW_FIELD, "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none")}
            />
          </DetailRow>
          <DetailRow label="Notes" htmlFor="notes">
            <Input
              id="notes"
              maxLength={5000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add"
              className={ROW_FIELD}
            />
          </DetailRow>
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
        </DetailRows>
      </DialogBody>

      <DialogFooter className="md:border-t md:px-6 md:py-4">
        <div className="flex w-full min-w-0 flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
          <div className="w-full empty:hidden"><ErrorNote error={error} fallback={errorFallback} /></div>
          <p className="truncate text-center text-[13px] text-muted-foreground md:min-w-0 md:flex-1 md:text-left md:text-sm">
            {playSummary(shown, result.type, result.coopWon)}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" className="max-md:hidden" onClick={() => void close(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {saving ? savingLabel : submitLabel}
            </Button>
          </div>
        </div>
      </DialogFooter>
    </form>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => void close(next)}
    >
      <DialogContent fullOnPhone className="gap-0 overflow-hidden p-0 sm:max-w-xl md:flex md:max-h-[90vh] md:flex-col" initialFocus={titleRef}>
        <DialogHeader className="flex-row! items-center gap-3! justify-start! md:border-b md:py-4 md:pr-14 md:pl-6">
          {gameImage && (
            <span className="relative size-9 shrink-0 overflow-hidden rounded-lg">
              <Image src={gameImage} alt="" fill sizes="36px" className="object-cover" />
            </span>
          )}
          <div className="min-w-0">
            <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none! md:text-base">
              {title}
            </DialogTitle>
            <DialogDescription className="truncate">{gameName}</DialogDescription>
          </div>
        </DialogHeader>
        {form}
        {confirmDialog}
      </DialogContent>
    </Dialog>
  );
}
