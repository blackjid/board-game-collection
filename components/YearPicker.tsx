"use client";

import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Period } from "@/lib/stats";
import { cn } from "@/lib/utils";

const periodLabel = (period: Period) => (period === "all" ? "All time" : String(period));

/** The year a page shows, kept in its URL */
export function YearPicker({
  years,
  selected,
  path = "/stats",
  allTime = true,
}: {
  years: number[];
  selected: Period;
  path?: string;
  /** Offer all years together too */
  allTime?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="h-10 md:h-9" />}
        aria-label={`Year: ${periodLabel(selected)}`}
      >
        {periodLabel(selected)}
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-32">
        {[...years, ...(allTime ? (["all"] as const) : [])].map((period) => (
          <DropdownMenuLinkItem
            key={period}
            aria-current={period === selected ? "page" : undefined}
            className={cn("min-h-10 md:min-h-0", period === selected && "font-semibold")}
            render={<Link href={`${path}?year=${period}`} scroll={false} replace />}
          >
            {periodLabel(period)}
            {period === selected && <Check className="ml-auto size-4" aria-hidden />}
          </DropdownMenuLinkItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
