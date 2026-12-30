"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Dices } from "lucide-react";

import { dayKey, formatKey } from "@/lib/play-day";
import { isCoop, outcomeLabel } from "@/lib/play-result";
import { cn } from "@/lib/utils";
import type { GamePlayData, PlaySummary } from "@/types/play";
import { monthName } from "./PlayList";

// A player's colour, like a playing piece: the same in both themes
const COLORS = ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#f472b6", "#a3e635", "#e7e5e4"];
// Darker than any player colour, with a light initial
const GUEST = "#78716c";
const MAX_PAWNS = 3;

function Pawn({ color, name, className }: { color: string; name: string; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 30 38" className={cn("h-[38px] w-[30px] drop-shadow-md", className)}>
      <path
        d="M15 1a8 8 0 0 1 5.5 13.8C24 19 25 26 27 32q1 5-3 5H6q-4 0-3-5c2-6 3-13 6.5-17.2A8 8 0 0 1 15 1z"
        fill={color}
        stroke="#0c0a09"
        strokeWidth="1.5"
      />
      <text x="15" y="32" textAnchor="middle" fontSize="13" fontWeight="600" fill={color === GUEST ? "#fff" : "#0c0a09"}>
        {[...name][0]?.toUpperCase()}
      </text>
    </svg>
  );
}

// The snake, for each number of columns: where a play sits, and the track from
// it to the next one. Which layout applies depends on the room there is.
const LAYOUTS = [
  { columns: 3, track: "@2xl:hidden" },
  { columns: 6, track: "hidden @2xl:block @[84rem]:hidden" },
  { columns: 9, track: "hidden @[84rem]:block" },
];

function cell(index: number, columns: number) {
  const row = Math.floor(index / columns);
  const at = index % columns;
  const leftward = row % 2 === 1;
  return { row: row + 1, column: leftward ? columns - at : at + 1, leftward, turns: at === columns - 1 };
}

const DOTS = "absolute border-dotted border-input/70";
const BAND_TOP = "top-[calc(var(--top)+var(--cover)/2-var(--band)/2)]";

/** From one play to the next: along the row, or round its end to the row below */
function Track({ index, columns, className }: { index: number; columns: number; className: string }) {
  const { leftward, turns } = cell(index, columns);
  if (!turns) {
    return (
      <span
        aria-hidden
        className={cn("absolute h-(--band) w-full bg-track", BAND_TOP, leftward ? "right-1/2" : "left-1/2", className)}
      >
        <span className={cn(DOTS, "inset-x-0 top-[calc(50%-1.5px)] border-t-[3px]")} />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "absolute h-[calc(var(--pitch)+var(--band))] w-[calc(var(--turn)+var(--band)/2)] border-(length:--band) border-track",
        BAND_TOP,
        leftward
          ? "right-1/2 rounded-[100%_0_0_100%/50%_0_0_50%] border-r-0"
          : "left-1/2 rounded-[0_100%_100%_0/0_50%_50%_0] border-l-0",
        className
      )}
    >
      <span
        className={cn(
          DOTS,
          "-top-[calc(var(--band)/2+1.5px)] -bottom-[calc(var(--band)/2+1.5px)] border-[3px]",
          leftward
            ? "right-0 -left-[calc(var(--band)/2+1.5px)] rounded-[100%_0_0_100%/50%_0_0_50%] border-r-0"
            : "left-0 -right-[calc(var(--band)/2+1.5px)] rounded-[0_100%_100%_0/0_50%_50%_0] border-l-0"
        )}
      />
    </span>
  );
}

function Space({
  play,
  month,
  colors,
  dimmed,
}: {
  play: GamePlayData;
  /** Set on a month's first play */
  month?: string;
  colors: Map<string, string>;
  dimmed: boolean;
}) {
  const name = play.game?.name || "Unknown game";
  const day = dayKey(play.playedAt);
  const winners = play.players.filter((p) => p.isWinner);
  const names = winners.map((p) => p.label ?? p.name).join(", ");
  const coop = isCoop(play.outcome) ? outcomeLabel(play.outcome) : null;
  const result = coop && names ? `${coop}: ${names}` : (coop ?? names);

  // Faded, but the cover's tile stays opaque: the track must not show through
  const fade = cn("motion-safe:transition-opacity", dimmed && "opacity-25 group-focus-visible:opacity-100");

  return (
    <Link
      href={`/game/${play.gameId}`}
      data-dimmed={dimmed || undefined}
      className="group relative z-10 flex h-full flex-col items-center rounded-lg pt-(--top) outline-ring focus-visible:outline-2"
    >
      <span className="relative block size-(--cover) motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5">
        {month && (
          // Above the pawns. Short where the columns are narrow
          <span aria-hidden className="absolute bottom-[calc(100%+18px)] left-0 text-[15px] leading-5 font-semibold whitespace-nowrap">
            <span className="@2xl:hidden">{monthName(month, "short")}</span>
            <span className="hidden @2xl:inline">{monthName(month)}</span>
          </span>
        )}
        <span className="absolute inset-0 overflow-hidden rounded-lg bg-card shadow-lg ring-4 ring-background">
          {play.game?.thumbnail ? (
            <Image src={play.game.thumbnail} alt="" fill sizes="112px" className={cn("object-contain", fade)} />
          ) : (
            <span className={cn("flex size-full items-center justify-center text-muted-foreground", fade)}>
              <Dices className="size-1/2" aria-hidden />
            </span>
          )}
        </span>
        <span className={cn("absolute -top-4 -right-3 flex flex-row-reverse items-end", fade)}>
          {winners.length > MAX_PAWNS && (
            <span aria-hidden className="rounded-full bg-foreground px-1 text-[10px] font-semibold text-background">
              +{winners.length - MAX_PAWNS}
            </span>
          )}
          {winners.slice(0, MAX_PAWNS).map((winner) => (
            <Pawn
              key={winner.id}
              name={winner.label ?? winner.name}
              color={(winner.playerId && colors.get(winner.playerId)) || GUEST}
              className="-ml-3.5"
            />
          ))}
        </span>
      </span>
      <span className={cn("mt-2 block w-full max-w-23 text-center text-[13px] leading-snug @2xl:max-w-36", fade)}>
        <span className="block truncate font-medium" title={name}>
          {name}
        </span>
        <span className="block truncate text-muted-foreground" title={result || undefined}>
          {formatKey(day, { month: "short", day: "numeric" })}
          <span className="sr-only">, {day.slice(0, 4)}</span>
          {result && ", "}
          {!coop && names && <span className="sr-only">won by </span>}
          {result}
        </span>
      </span>
    </Link>
  );
}

/** Plays as the spaces of a board game track, newest first */
export function PlayTimeline({
  plays,
  winners,
}: {
  plays: GamePlayData[];
  winners: PlaySummary["winners"];
}) {
  const [who, setWho] = useState<string | null>(null);
  // Gone after a delete or another filter
  const chosen = winners.find((w) => w.id === who);
  const colors = new Map(winners.map((w) => [w.id, COLORS[w.color % COLORS.length]]));
  const won = (play: GamePlayData) => play.players.some((p) => p.isWinner && p.playerId === chosen?.id);

  return (
    <div className="@container">
      {winners.length > 0 && (
        <div className="mb-4 flex items-start gap-2 sm:gap-4">
          <span id="timeline-wins" className="flex h-11 shrink-0 items-center text-muted-foreground">
            Wins
          </span>
          {/* One row on a phone, scrolling in itself. `relative` keeps the sr-only words
              inside it, and the padding keeps focus rings whole */}
          <div
            role="group"
            aria-labelledby="timeline-wins"
            className="relative -m-1 flex min-w-0 flex-1 gap-1 p-1 max-sm:scroll-row max-sm:-mr-4 sm:flex-wrap"
          >
            {winners.map((winner) => (
              <button
                key={winner.id}
                type="button"
                aria-pressed={winner.id === chosen?.id}
                onClick={() => setWho(winner.id === chosen?.id ? null : winner.id)}
                // A browser leaves a button that is only just in view where it is
                onFocus={(e) => e.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
                className="flex h-11 shrink-0 items-center gap-2 rounded-lg pr-2.5 pl-1.5 font-medium outline-ring hover:bg-muted focus-visible:outline-2 aria-pressed:bg-muted"
              >
                <Pawn color={colors.get(winner.id)!} name={winner.name} className="h-[30px] w-6" />
                {winner.name}{" "}
                <span className="font-normal text-muted-foreground">
                  {winner.wins}{" "}
                  <span className="sr-only">{winner.wins === 1 ? "win" : "wins"}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <p role="status" className="sr-only">
        {chosen
          ? `Highlighting the wins of ${chosen.name}: ${plays.filter(won).length} of the plays shown`
          : ""}
      </p>
      <ol
        aria-label="Plays, newest first"
        className="grid grid-cols-3 px-6 [--band:1.625rem] [--cover:3.5rem] [--pitch:9.25rem] [--top:2.75rem] [--turn:3.75rem] @2xl:grid-cols-6 @2xl:px-12 @2xl:[--band:2.75rem] @2xl:[--cover:5rem] @2xl:[--pitch:11.75rem] @2xl:[--turn:4.5rem] @5xl:px-14 @5xl:[--band:4rem] @5xl:[--cover:7rem] @5xl:[--pitch:13.75rem] @5xl:[--turn:6.5rem] @[84rem]:grid-cols-9"
      >
        {plays.map((play, i) => {
          const month = dayKey(play.playedAt).slice(0, 7);
          const newMonth = i === 0 || dayKey(plays[i - 1].playedAt).slice(0, 7) !== month;
          const [three, six, nine] = LAYOUTS.map(({ columns }) => cell(i, columns));
          return (
            <li
              key={play.id}
              style={
                {
                  "--c3": three.column, "--r3": three.row,
                  "--c6": six.column, "--r6": six.row,
                  "--c9": nine.column, "--r9": nine.row,
                } as React.CSSProperties
              }
              className="relative col-start-(--c3) row-start-(--r3) h-(--pitch) min-w-0 @2xl:col-start-(--c6) @2xl:row-start-(--r6) @[84rem]:col-start-(--c9) @[84rem]:row-start-(--r9)"
            >
              {i < plays.length - 1 &&
                LAYOUTS.map((layout) => (
                  <Track key={layout.columns} index={i} columns={layout.columns} className={layout.track} />
                ))}
              <Space
                play={play}
                month={newMonth ? month : undefined}
                colors={colors}
                dimmed={!!chosen && !won(play)}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
