"use client";

import { ChevronDown, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

export type ResultType = "competitive" | "coop" | "team";

export const RESULT_TYPES: [ResultType, string][] = [
  ["competitive", "Competitive"],
  ["coop", "Co-op"],
  ["team", "Teams"],
];
const TEAMS = ["A", "B", "C", "D", "E", "F"];

/** The teams to choose from, with the stored one */
export const teamNames = (current: string) => [...new Set([...TEAMS, current].filter(Boolean))];

export const flipSign = (score: string) => (score.startsWith("-") ? score.slice(1) : `-${score}`);

export interface PlayResultFieldsProps {
  open: boolean;
  onToggle: () => void;
  type: ResultType;
  onTypeChange: (type: ResultType) => void;
  coopWon: boolean | null;
  onCoopWonChange: (won: boolean) => void;
  /** The named players, with the score as typed */
  players: { id: string; name: string; score: string; team: string }[];
  onPlayerChange: (id: string, updates: { score?: string; team?: string }) => void;
  lowestWins: boolean;
  onLowestWinsChange: (lowest: boolean) => void;
  /** Who the scores make winners, if at least two have one */
  suggested: string[] | null;
  /** The winners are the suggested ones, not picked by hand */
  following: boolean;
  matches: boolean;
  onUseScores: () => void;
}

const choice = "flex items-center gap-1.5 text-sm cursor-pointer";

/** The optional part of the play form: result type, teams and scores */
export function PlayResultFields({
  open,
  onToggle,
  type,
  onTypeChange,
  coopWon,
  onCoopWonChange,
  players,
  onPlayerChange,
  lowestWins,
  onLowestWinsChange,
  suggested,
  following,
  matches,
  onUseScores,
}: PlayResultFieldsProps) {
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex items-center gap-1.5 text-base font-medium"
      >
        <Chevron className="size-4" />
        Scores and result
      </button>

      {open && (
        <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
          <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
            <legend className="sr-only">Result type</legend>
            {RESULT_TYPES.map(([value, label]) => (
              <label key={value} className={choice}>
                <input
                  type="radio"
                  name="result-type"
                  className="accent-primary"
                  checked={type === value}
                  onChange={() => onTypeChange(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>

          {type === "coop" && (
            <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
              <legend className="sr-only">Co-op result</legend>
              {[true, false].map((won) => (
                <label key={String(won)} className={choice}>
                  <input
                    type="radio"
                    name="coop-result"
                    className="accent-primary"
                    checked={coopWon === won}
                    onChange={() => onCoopWonChange(won)}
                  />
                  {won ? "We won" : "We lost"}
                </label>
              ))}
            </fieldset>
          )}

          {players.length === 0 && (
            <p className="text-sm text-muted-foreground">Add players first.</p>
          )}
          {players.map((player) => (
            <div key={player.id} className="flex items-center gap-2">
              <span className="flex-1 min-w-0 truncate text-sm">{player.name}</span>
              {type === "team" && (
                <select
                  aria-label={`Team of ${player.name}`}
                  value={player.team}
                  onChange={(e) => onPlayerChange(player.id, { team: e.target.value })}
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="">Team…</option>
                  {teamNames(player.team).map((team) => (
                    <option key={team} value={team}>
                      Team {team}
                    </option>
                  ))}
                </select>
              )}
              <Input
                aria-label={`Score of ${player.name}`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="Score"
                value={player.score}
                onChange={(e) => onPlayerChange(player.id, { score: e.target.value })}
                className="w-20"
              />
              {/* Phone decimal keypads have no minus key */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Change the sign of ${player.name}'s score`}
                onClick={() =>
                  onPlayerChange(player.id, { score: flipSign(player.score) })
                }
              >
                ±
              </Button>
            </div>
          ))}

          {type !== "coop" && (
            <>
              <label className={choice}>
                <Checkbox
                  checked={lowestWins}
                  onCheckedChange={(checked) => onLowestWinsChange(checked === true)}
                />
                Lowest score wins
              </label>
              <div role="status" className="text-sm text-muted-foreground">
                {suggested && following && (
                  <p>Winner from the scores: {suggested.join(", ")}. Tap a trophy to change it.</p>
                )}
                {suggested && !following && !matches && (
                  <p className="flex flex-wrap items-center gap-2">
                    The scores suggest {suggested.join(", ")}.
                    <Button type="button" variant="outline" size="sm" onClick={onUseScores}>
                      Use scores
                    </Button>
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
