"use client";

import type { ReactNode } from "react";
import { Trophy, Users } from "lucide-react";

import { AddPlayer } from "@/components/AddPlayer";
import type { PlayerRow } from "@/components/PlayFormDialog";
import { WhichPlayer } from "@/components/WhichPlayer";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { PHONE_HEADING as HEADING, SEGMENT, SEGMENTS } from "@/components/ui/phone-form";
import { cn } from "@/lib/utils";
import type { PrefillPlayer } from "@/types/play";

export type ResultType = "competitive" | "coop" | "team";

const RESULT_TYPES: [ResultType, string][] = [
  ["competitive", "Competitive"],
  ["coop", "Co-op"],
  ["team", "Teams"],
];
const TEAMS = ["A", "B", "C", "D", "E", "F"];

/** The teams to choose from, with the stored one */
const teamNames = (current: string) => [...new Set([...TEAMS, current].filter(Boolean))];

const flipSign = (score: string) => (score.startsWith("-") ? score.slice(1) : `-${score}`);

const nameOf = (player: PrefillPlayer) => player.label ?? player.name;

function Segments<T>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly (readonly [T, string])[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{legend}</legend>
      <div className={SEGMENTS}>
        {options.map(([option, label]) => (
          <label key={label} className={SEGMENT}>
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ============================================================================
// Who played
// ============================================================================

interface WhoPlayedProps {
  /** Those who played */
  players: PlayerRow[];
  /** Offered with one tap; who is chosen keeps the place in this list */
  recent: PrefillPlayer[];
  lastGroup: PrefillPlayer[];
  onAdd: (player: PrefillPlayer) => void;
  onAddGroup: () => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, updates: Partial<PlayerRow>) => void;
}

/** People are chips: a tap adds one, another takes them out */
export function WhoPlayed({
  players,
  recent,
  lastGroup,
  onAdd,
  onAddGroup,
  onRemove,
  onUpdate,
}: WhoPlayedProps) {
  const rowOf = (player: PrefillPlayer) => players.find((p) => p.playerId && p.playerId === player.playerId);
  const others = players.filter((p) => !recent.some((r) => r.playerId && r.playerId === p.playerId));
  const chip = (key: string, player: PrefillPlayer, row?: PlayerRow) => (
    <button
      key={key}
      type="button"
      aria-pressed={!!row}
      onClick={() => (row ? onRemove(row.id) : onAdd(player))}
      className={cn(
        "flex min-h-11 min-w-11 max-w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border px-4 text-[15px] font-medium outline-none transition-colors md:min-h-9 md:px-3.5 md:text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50",
        row ? "border-foreground bg-foreground text-background" : "border-input hover:bg-muted",
        row?.choices && "border-warning"
      )}
    >
      <span className="truncate">{nameOf(player)}</span>{" "}
      {player.isYou && <span className="shrink-0 text-xs opacity-70">you</span>}
      {row && !row.playerId && row.isGuest && <span className="shrink-0 text-xs opacity-70">Guest</span>}
    </button>
  );

  return (
    <section aria-labelledby="who-played" className="space-y-3">
      <h3 id="who-played" className={HEADING}>
        Who played?
      </h3>
      {/* Of use only for a group that is not chosen yet */}
      {lastGroup.length > 0 && players.length === 0 && (
        <Button
          type="button"
          variant="secondary"
          className="h-11 w-full justify-start rounded-xl md:h-9 md:w-auto md:max-w-full md:rounded-lg"
          onClick={onAddGroup}
        >
          <Users className="size-4" />
          <span className="truncate">Last group: {lastGroup.map(nameOf).join(", ")}</span>
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        {recent.map((player) => chip(`recent-${player.playerId ?? player.name}`, player, rowOf(player)))}
        {others.map((row) => chip(row.id, row, row))}
        <AddPlayer onPick={onAdd} exclude={[...recent, ...players].map((p) => p.playerId)} />
      </div>
      {players.map((row) => (
        <WhichPlayer key={row.id} player={row} onChoose={(updates) => onUpdate(row.id, updates)} />
      ))}
    </section>
  );
}

// ============================================================================
// Result
// ============================================================================

interface ResultFieldsProps {
  type: ResultType;
  onTypeChange: (type: ResultType) => void;
  coopWon: boolean | null;
  onCoopWonChange: (won: boolean) => void;
  /** Those who played, with the score as typed */
  players: { id: string; name: string; score: string; team: string; isWinner: boolean }[];
  onPlayerChange: (id: string, updates: { score?: string; team?: string }) => void;
  onToggleWinner: (id: string) => void;
  lowestWins: boolean;
  onLowestWinsChange: (lowest: boolean) => void;
  /** Who the scores make winners, if at least two have one */
  suggested: string[] | null;
  /** The winners are the suggested ones, not picked by hand */
  following: boolean;
  matches: boolean;
  onUseScores: () => void;
}

export function ResultFields({
  type,
  onTypeChange,
  coopWon,
  onCoopWonChange,
  players,
  onPlayerChange,
  onToggleWinner,
  lowestWins,
  onLowestWinsChange,
  suggested,
  following,
  matches,
  onUseScores,
}: ResultFieldsProps) {
  return (
    <section aria-labelledby="play-result" className="space-y-3">
      <h3 id="play-result" className={HEADING}>
        Result <span className="text-sm font-normal text-muted-foreground">optional</span>
      </h3>
      <Segments
        legend="Result type"
        name="result-type"
        options={RESULT_TYPES}
        value={type}
        onChange={onTypeChange}
      />
      {type === "coop" && (
        <Segments
          legend="Co-op result"
          name="coop-result"
          options={[
            [true, "We won"],
            [false, "We lost"],
          ]}
          value={coopWon}
          onChange={onCoopWonChange}
        />
      )}

      <ul className="divide-y divide-border">
        {players.map((player) => (
          <li key={player.id} className="flex flex-wrap items-center justify-end gap-2 py-1.5 md:py-1">
            <span className="min-w-18 flex-1 truncate text-[15px] font-medium md:text-sm">{player.name}</span>
            {/* Where the name leaves no room, they go under it together */}
            <div className="flex gap-2">
              {type === "team" && (
                <select
                  aria-label={`Team of ${player.name}`}
                  value={player.team}
                  onChange={(e) => onPlayerChange(player.id, { team: e.target.value })}
                  className="h-11 rounded-lg md:h-9 md:text-sm border border-input bg-background px-2 text-base"
                >
                  <option value="">Team…</option>
                  {teamNames(player.team).map((team) => (
                    <option key={team} value={team}>
                      Team {team}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative">
                {/* The decimal keypad of a phone has no minus key */}
                <button
                  type="button"
                  aria-label={`Change the sign of ${player.name}'s score`}
                  className="absolute inset-y-0 left-0 w-10 rounded-l-lg text-muted-foreground md:hidden"
                  onClick={() => onPlayerChange(player.id, { score: flipSign(player.score) })}
                >
                  ±
                </button>
                <Input
                  aria-label={`Score of ${player.name}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Score"
                  value={player.score}
                  onChange={(e) => onPlayerChange(player.id, { score: e.target.value })}
                  className={cn("text-right max-md:pl-9", type === "team" ? "w-23" : "w-26")}
                />
              </div>
              {type !== "coop" && (
                <Button
                  type="button"
                  variant={player.isWinner ? "default" : "secondary"}
                  className="size-11 rounded-lg p-0 md:size-9"
                  aria-pressed={player.isWinner}
                  aria-label={`${player.name} won`}
                  onClick={() => onToggleWinner(player.id)}
                >
                  <Trophy className="size-4" />
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {type !== "coop" && (
        <>
          <label className="flex min-h-11 items-center justify-between text-[15px] md:min-h-9 md:text-sm">
            Lowest score wins
            <Checkbox
              checked={lowestWins}
              onCheckedChange={(checked) => onLowestWinsChange(checked === true)}
            />
          </label>
          <div role="status" className="text-sm text-muted-foreground">
            {suggested && !following && !matches && (
              <p className="flex flex-wrap items-center gap-2">
                The scores suggest {suggested.join(", ")}.
                <Button type="button" variant="outline" onClick={onUseScores}>
                  Use scores
                </Button>
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// ============================================================================
// Details
// ============================================================================

/** A field without a frame, at the end of its row */
export const ROW_FIELD =
  "min-w-0 flex-1 justify-end border-0 bg-transparent px-2 text-right shadow-none dark:bg-transparent";

export function DetailRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 md:min-h-11">
      <label htmlFor={htmlFor} className="shrink-0 text-[15px] md:text-sm">
        {label}
      </label>
      {children}
    </div>
  );
}

export function DetailRows({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="play-details">
      <h3 id="play-details" className={cn(HEADING, "pb-1")}>
        Details
      </h3>
      <div className="divide-y divide-border border-b border-border">{children}</div>
    </section>
  );
}

/** "4 players, Chris won": what the button is about to save */
export function playSummary(
  players: { name: string; label?: string; isWinner: boolean; team: string }[],
  type: ResultType,
  coopWon: boolean | null
) {
  if (players.length === 0) return "Choose at least one player";
  const count = `${players.length} ${players.length === 1 ? "player" : "players"}`;
  if (type === "coop") return coopWon === null ? count : `${count}, you ${coopWon ? "won" : "lost"}`;
  const winners = players.filter((p) => p.isWinner);
  if (winners.length === 0) return count;
  const teams = [...new Set(winners.map((p) => p.team))];
  if (type === "team" && teams.every(Boolean)) return `${count}, team ${teams.join(" and ")} won`;
  return `${count}, ${winners.map((p) => p.label ?? p.name).join(", ")} won`;
}
