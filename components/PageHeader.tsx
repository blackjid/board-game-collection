"use client";

import Link from "next/link";
import { ArrowLeft, ChevronDown } from "lucide-react";

import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { pageWidth, type PageWidth } from "@/lib/page-width";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /** The page's h1. Left out where the content has its own, as on a game */
  title?: React.ReactNode;
  count?: number;
  back?: { href: string; label: string };
  /** Before the title, e.g. the X that ends a selection */
  leading?: React.ReactNode;
  /** False where there is no way into the sidebar, as for share-link visitors */
  showSidebarTrigger?: boolean;
  /** On a phone, a chevron by the title opens the sidebar's sheet; this names it */
  sheetLabel?: string;
  /** See lib/page-width.ts: give the content the same */
  width?: PageWidth;
  className?: string;
  /** Controls, at the right; the "..." menu last */
  children?: React.ReactNode;
}

/** The one header of a page */
export function PageHeader({
  title,
  count,
  back,
  leading,
  showSidebarTrigger = true,
  sheetLabel,
  width,
  className,
  children,
}: PageHeaderProps) {
  const { state, openMobile, setOpenMobile } = useSidebar();

  return (
    // Printed pages keep the title (globals.css)
    <header
      data-slot="page-header"
      className={cn("sticky top-0 z-30 bg-background print:static", !title && "print:hidden", className)}
    >
      <div className={cn(pageWidth(width), "flex min-h-16 flex-wrap items-center gap-2 py-3")}>
        {/* Where the sidebar is on screen, it has its own. Phones have the tab bar and the title */}
        {showSidebarTrigger && (
          <SidebarTrigger
            className={cn("-ml-2 size-10 max-md:hidden print:hidden", state === "expanded" && "md:hidden")}
          />
        )}
        {back && (
          <Link
            href={back.href}
            className={cn(
              "inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-muted print:hidden max-md:-ml-2 md:h-9 md:px-3",
              // Without the trigger before it, its arrow lines up with the content
              (state === "expanded" || !showSidebarTrigger) && "md:-ml-3"
            )}
          >
            <ArrowLeft className="size-4" aria-hidden />
            {/* Beside a title there is no room for it on a phone */}
            <span className={cn(title && "max-sm:sr-only")}>{back.label}</span>
          </Link>
        )}
        {leading && <div className="flex shrink-0 items-center print:hidden">{leading}</div>}
        {title && (
          // A small basis: a long title is cut short before the controls wrap
          <div data-page-title className="flex min-w-24 flex-1 basis-24 items-baseline gap-3">
            {/* The button is beside the h1: not in its name, nor cut off with it */}
            <div className={sheetLabel ? "relative flex min-w-0 items-center md:contents" : "contents"}>
            <h1
              title={typeof title === "string" ? title : undefined}
              className={cn(
                "min-w-0 break-words text-[22px] font-semibold tracking-tight md:text-xl print:line-clamp-none print:overflow-visible print:whitespace-normal",
                // With no controls a phone has room for a second line
                children ? "truncate" : "line-clamp-2 sm:line-clamp-1"
              )}
            >
              {title}
            </h1>
            {sheetLabel && (
              <button
                type="button"
                aria-label={sheetLabel}
                aria-haspopup="dialog"
                aria-expanded={openMobile}
                onClick={() => setOpenMobile(true)}
                // Stretched over the title: all of it opens the sheet
                className="flex size-10 shrink-0 items-center justify-center rounded-lg after:absolute after:inset-0 md:hidden print:hidden"
              >
                <ChevronDown className="size-[18px]" aria-hidden />
              </button>
            )}
            </div>
            {count !== undefined && <span data-count className="text-sm text-muted-foreground">{count}</span>}
          </div>
        )}
        {children && (
          <div className="ml-auto flex min-w-0 items-center gap-1 md:gap-2 print:hidden">{children}</div>
        )}
      </div>
    </header>
  );
}
