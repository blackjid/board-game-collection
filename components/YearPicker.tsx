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

/** The statistics page's year, kept in the URL */
export function YearPicker({ years, selected }: { years: number[]; selected: Period }) {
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
        {[...years, "all" as const].map((period) => (
          <DropdownMenuLinkItem
            key={period}
            aria-current={period === selected ? "page" : undefined}
            className={cn("min-h-10 md:min-h-0", period === selected && "font-semibold")}
            render={<Link href={`/stats?year=${period}`} scroll={false} replace />}
          >
            {periodLabel(period)}
            {period === selected && <Check className="ml-auto size-4" aria-hidden />}
          </DropdownMenuLinkItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
