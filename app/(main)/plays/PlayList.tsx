"use client";

import Image from "next/image";
import Link from "next/link";
import { Dices, MoreVertical, Pencil, RotateCcw, Trash2 } from "lucide-react";

import { ExpandableNote } from "@/components/ExpandableNote";
import { PlayMilestones } from "@/components/PlayMilestones";
import { PlayerName } from "@/components/PlayerName";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { dayKey, formatKey } from "@/lib/play-day";
import { outcomeLabel } from "@/lib/play-result";
import { cn } from "@/lib/utils";
import type { GamePlayData, PlaySummary } from "@/types/play";

export interface PlayActions {
  canModify: (play: GamePlayData) => boolean;
  onPlayAgain: (play: GamePlayData) => void;
  onEdit: (play: GamePlayData) => void;
  onDelete: (play: GamePlayData) => void;
  /** Left out for those who may not add players */
  onTrackGuest?: (name: string) => void;
}

export const dayId = (day: string) => `day-${day}`;

export const playCount = (count: number) => `${count} ${count === 1 ? "play" : "plays"}`;

/** "December" or "Dec", with the year once it is not this one */
export function monthName(month: string, width: "long" | "short" = "long"): string {
  const thisYear = month.startsWith(String(new Date().getUTCFullYear()));
  return formatKey(month, { month: width, ...(!thisYear && { year: "numeric" }) });
}

/** How many plays each month has, loaded or not */
export function monthTotals(days: PlaySummary["days"]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const [day, { count }] of Object.entries(days)) {
    const month = day.slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + count);
  }
  return totals;
}

/** Plays come newest first, so a month's are together */
function byMonth(plays: GamePlayData[]) {
  const months: { month: string; plays: GamePlayData[] }[] = [];
  for (const play of plays) {
    const month = dayKey(play.playedAt).slice(0, 7);
    if (months.at(-1)?.month === month) months.at(-1)!.plays.push(play);
    else months.push({ month, plays: [play] });
  }
  return months;
}

function Players({ play, onTrackGuest }: { play: GamePlayData } & Pick<PlayActions, "onTrackGuest">) {
  const result = outcomeLabel(play.outcome);
  // Teammates side by side; else the winners first, then by score
  const players = [...play.players].sort((a, b) =>
    play.outcome === "team"
      ? (a.team ?? "").localeCompare(b.team ?? "")
      : Number(b.isWinner) - Number(a.isWinner) || (b.score ?? 0) - (a.score ?? 0)
  );

  return (
    <p className="mt-0.5 flex flex-wrap gap-x-3.5 gap-y-1">
      {result && <span className="font-medium">{result}</span>}
      {players.map((player) => (
        <span
          key={player.id}
          className={cn(
            // A long name must wrap, not widen a phone
            "max-w-full min-w-0 [overflow-wrap:anywhere]",
            player.isWinner ? "font-semibold text-warning" : "text-muted-foreground"
          )}
        >
          <PlayerName player={player} onTrackGuest={onTrackGuest} />
          {player.score !== null && <span> {player.score}</span>}
          {player.team && <span> · Team {player.team}</span>}
          {player.isWinner && <span className="sr-only"> (winner)</span>}
        </span>
      ))}
    </p>
  );
}

function PlayRow({
  play,
  firstOfDay,
  actions,
}: {
  play: GamePlayData;
  firstOfDay: boolean;
  actions: PlayActions;
}) {
  const day = dayKey(play.playedAt);
  const name = play.game?.name || "Unknown game";
  const expansions = play.expansionsUsed.map((e) => e.name);
  const meta = [play.location, play.duration && `${play.duration} min`].filter(Boolean).join(", ");
  const expansionNote = expansions.length > 0 && (
    <span className="block" title={expansions.join(", ")}>
      +{expansions.length} expansion{expansions.length === 1 ? "" : "s"}
    </span>
  );
  const loggedBy = `Logged by ${play.loggedById ? play.loggedBy?.name || "Unknown" : "Deleted user"}`;

  const items = (
    Item: typeof DropdownMenuItem | typeof ContextMenuItem,
    Group: typeof DropdownMenuGroup | typeof ContextMenuGroup,
    Label: typeof DropdownMenuLabel | typeof ContextMenuLabel,
    Separator: typeof DropdownMenuSeparator | typeof ContextMenuSeparator
  ) => (
    <>
      <Item onClick={() => actions.onPlayAgain(play)}>
        <RotateCcw className="size-4" />
        Play again
      </Item>
      {actions.canModify(play) && (
        <>
          <Item onClick={() => actions.onEdit(play)}>
            <Pencil className="size-4" />
            Edit play
          </Item>
          <Separator />
          <Item variant="destructive" onClick={() => actions.onDelete(play)}>
            <Trash2 className="size-4" />
            Delete play
          </Item>
        </>
      )}
      <Separator />
      <Group>
        <Label className="font-normal text-muted-foreground">{loggedBy}</Label>
      </Group>
    </>
  );

  return (
    <li
      {...(firstOfDay && { id: dayId(day), tabIndex: -1 })}
      className="scroll-mt-[calc(5rem+var(--safe-top))] md:rounded-[10px]"
    >
      <ContextMenu>
        <ContextMenuTrigger className="group flex items-start gap-3 rounded-[10px] py-3 hover:bg-card @md:items-center @md:gap-[18px] @md:px-3">
          <time
            dateTime={day}
            className={cn(
              "hidden w-11 shrink-0 text-center leading-tight text-muted-foreground @md:block",
              // Said once a day, but still read with every play
              !firstOfDay && "opacity-0"
            )}
          >
            <span className="block text-xl font-semibold text-foreground">
              {formatKey(day, { day: "numeric" })}
            </span>
            <span className="text-[13px]">{formatKey(day, { weekday: "short" })}</span>
          </time>
          <Link
            href={`/game/${play.gameId}`}
            aria-label={name}
            className="relative size-14 shrink-0"
          >
            {play.game?.thumbnail ? (
              <Image
                src={play.game.thumbnail}
                alt=""
                fill
                sizes="56px"
                className="rounded-[3px] object-contain"
              />
            ) : (
              <span className="flex size-full items-center justify-center rounded bg-muted text-muted-foreground">
                <Dices className="size-6" aria-hidden />
              </span>
            )}
          </Link>
          <div className="min-w-0 flex-1 break-words">
            <h3 className="text-[15px] font-semibold">
              <Link href={`/game/${play.gameId}`} className="hover:underline">
                {name}
              </Link>
              <PlayMilestones play={play} className="ml-2" />
            </h3>
            <Players play={play} onTrackGuest={actions.onTrackGuest} />
            {play.notes && (
              <ExpandableNote className="mt-0.5 text-[13px] text-muted-foreground">{play.notes}</ExpandableNote>
            )}
            <div className="mt-0.5 text-[13px] text-muted-foreground @xl:hidden">
              {meta}
              {expansionNote}
            </div>
          </div>
          <div className="hidden w-40 shrink-0 text-right text-muted-foreground @xl:block">
            {meta}
            {expansionNote}
          </div>
          <div className="flex shrink-0 flex-col items-end">
            <time dateTime={day} className="text-[13px] text-muted-foreground @md:hidden">
              {formatKey(day, { weekday: "short" })} {formatKey(day, { day: "numeric" })}
            </time>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Actions for play of ${name}`}
                    className="max-md:size-10 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:data-popup-open:opacity-100"
                  />
                }
              >
                <MoreVertical className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {items(DropdownMenuItem, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuSeparator)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-52">
          {items(ContextMenuItem, ContextMenuGroup, ContextMenuLabel, ContextMenuSeparator)}
        </ContextMenuContent>
      </ContextMenu>
    </li>
  );
}

export function PlayList({
  plays,
  days,
  actions,
}: {
  plays: GamePlayData[];
  days: PlaySummary["days"];
  actions: PlayActions;
}) {
  const totals = monthTotals(days);

  return (
    <div className="@container space-y-7 text-sm">
      {byMonth(plays).map(({ month, plays: inMonth }) => (
          <section key={month} aria-labelledby={`month-${month}`}>
            <div className="mb-1.5 flex justify-between gap-3 border-b border-border pb-2 @md:px-3">
              <h2 id={`month-${month}`} className="text-[15px] font-semibold">
                {monthName(month)}
              </h2>
              <span className="text-muted-foreground">{playCount(totals.get(month) ?? inMonth.length)}</span>
            </div>
            <ul className="max-md:divide-y max-md:divide-border">
              {inMonth.map((play, i) => (
                <PlayRow
                  key={play.id}
                  play={play}
                  firstOfDay={i === 0 || dayKey(inMonth[i - 1].playedAt) !== dayKey(play.playedAt)}
                  actions={actions}
                />
              ))}
            </ul>
          </section>
      ))}
    </div>
  );
}
