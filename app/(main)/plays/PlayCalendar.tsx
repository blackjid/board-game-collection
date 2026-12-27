"use client";

import { useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { formatKey } from "@/lib/play-day";
import type { PlaySummary } from "@/types/play";
import { monthName, monthTotals, playCount } from "./PlayList";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const shiftMonth = (month: string, by: number) => {
  const date = new Date(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return date.toISOString().slice(0, 7);
};

/** The weeks of a month, Monday first; null outside the month */
function weeks(month: string): (number | null)[][] {
  const [year, m] = month.split("-").map(Number);
  const before = (new Date(Date.UTC(year, m - 1, 1)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((before + length) / 7) * 7 }, (_, i) => {
    const day = i - before + 1;
    return day > 0 && day <= length ? day : null;
  });
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

function monthSummary(month: string, count: number, leaders: PlaySummary["leaders"]) {
  const current = month === new Date().toISOString().slice(0, 7);
  const when = current ? "this month" : `in ${monthName(month)}`;
  if (!count) return `No plays ${when}.`;
  const leader = leaders[month];
  const times = leader && (["once", "twice"][leader.wins - 1] ?? `${leader.wins} times`);
  return `${playCount(count)} ${when}.${leader ? ` ${leader.name} won ${times}.` : ""}`;
}

/** Which days have plays; a day with plays jumps to them */
export function PlayCalendar({
  summary,
  jump,
  onDay,
}: {
  summary: PlaySummary;
  /** A day whose plays are loading, or could not be loaded */
  jump: { day: string; error?: unknown } | null;
  onDay: (day: string) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const totals = monthTotals(summary.days);
  const months = [...totals.keys()].sort();
  const first = months[0];
  const last = months[months.length - 1];
  if (!last) return null;
  // A delete or a filter can leave the chosen month outside the plays
  const month = chosen && chosen >= first && chosen <= last ? chosen : last;

  return (
    <div>
      <div className="mb-2 flex items-center gap-1">
        <h2 aria-live="polite" className="flex-1 text-[15px] font-semibold">
          {formatKey(month, { month: "long", year: "numeric" })}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous month"
          disabled={month <= first}
          onClick={() => setChosen(shiftMonth(month, -1))}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next month"
          disabled={month >= last}
          onClick={() => setChosen(shiftMonth(month, 1))}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <table className="-mx-1 w-[calc(100%+0.5rem)] table-fixed border-separate border-spacing-1 text-center">
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th key={weekday} scope="col" className="text-xs font-normal text-muted-foreground">
                <span aria-hidden>{weekday[0]}</span>
                <span className="sr-only">{weekday}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks(month).map((week, i) => (
            <tr key={i}>
              {week.map((day, j) => {
                if (!day) return <td key={j} />;
                const key = `${month}-${String(day).padStart(2, "0")}`;
                const played = summary.days[key];
                return (
                  <td key={j} className="h-10 p-0 text-[13px] text-muted-foreground">
                    {played ? (
                      <button
                        type="button"
                        onClick={() => onDay(key)}
                        aria-label={`${formatKey(key, { month: "long", day: "numeric" })}: ${playCount(played.count)}`}
                        title={played.game.name}
                        aria-busy={jump?.day === key && !jump.error}
                        className="relative block h-10 w-full rounded-[5px] outline-ring hover:bg-muted focus-visible:outline-2"
                      >
                        {played.game.thumbnail ? (
                          <Image
                            src={played.game.thumbnail}
                            alt=""
                            fill
                            sizes="40px"
                            className="object-contain"
                          />
                        ) : (
                          <span className="flex size-full items-center justify-center rounded-[5px] bg-muted font-semibold text-foreground">
                            {day}
                          </span>
                        )}
                        {played.count > 1 && (
                          <span className="absolute -right-0.5 -bottom-0.5 rounded-full bg-foreground px-1 text-[10px] leading-4 font-semibold text-background">
                            {played.count}
                          </span>
                        )}
                      </button>
                    ) : (
                      day
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-muted-foreground">
        {monthSummary(month, totals.get(month) ?? 0, summary.leaders)}
      </p>
      <p role="status" className="mt-2 flex items-center gap-2 text-muted-foreground empty:mt-0">
        {jump && !jump.error && (
          <>
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            Loading plays…
          </>
        )}
      </p>
      {!!jump?.error && (
        <ErrorNote
          error={jump.error}
          fallback="Failed to load that day"
          onRetry={() => onDay(jump.day)}
        />
      )}
    </div>
  );
}
