"use client";

import Link from "next/link";
import { ArrowLeft, ChevronDown } from "lucide-react";

import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { pageWidth, type PageWidth } from "@/lib/page-width";
import { useBack, type BackTarget } from "@/lib/use-back";
import { cn } from "@/lib/utils";

/** Its arrow lines up with the content where nothing is before it */
function BackLink({ to, within, titled, flush, className }: { to: BackTarget; within?: RegExp; titled: boolean; flush: boolean; className?: string }) {
  const { href, label, onClick } = useBack(to, within);
  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-muted print:hidden max-md:-ml-2 md:h-9 md:px-3",
        flush && "md:-ml-3",
        className
      )}
    >
      <ArrowLeft className="size-4" aria-hidden />
      {/* Beside a title there is no room for it on a phone */}
      <span className={cn(titled && "max-sm:sr-only")}>{label}</span>
    </Link>
  );
}

interface PageHeaderProps {
  /** The page's h1. Left out where the content has its own, as on a game */
  title?: React.ReactNode;
  /** Not on a phone: there a page has no counts in its header */
  count?: React.ReactNode;
  /** A small icon after the title, never cut off with it */
  mark?: React.ReactNode;
  /** Where back leads for a reader who came from outside the app (lib/use-back.ts) */
  back?: BackTarget;
  /** The same for phones only: wider windows have the sidebar */
  phoneBack?: BackTarget;
  /** Pages that belong together: back leaves all of them */
  backWithin?: RegExp;
  /** Before the title, e.g. the X that ends a selection */
  leading?: React.ReactNode;
  /** False where there is no way into the sidebar, as for share-link visitors */
  showSidebarTrigger?: boolean;
  /** On a phone, a chevron by the title opens the sidebar as a panel under it; this names it */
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
  mark,
  back,
  phoneBack,
  backWithin,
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
      className={cn("sticky top-0 z-30 bg-background pt-(--safe-top) print:static", !title && "print:hidden", className)}
    >
      <div className={cn(pageWidth(width), "flex min-h-16 flex-wrap items-center gap-2 py-3")}>
        {/* Where the sidebar is on screen, it has its own. Phones have the tab bar and the title */}
        {showSidebarTrigger && (
          <SidebarTrigger
            className={cn("-ml-2 size-10 max-md:hidden print:hidden", state === "expanded" && "md:hidden")}
          />
        )}
        {back && (
          <BackLink to={back} within={backWithin} titled={!!title} flush={state === "expanded" || !showSidebarTrigger} />
        )}
        {phoneBack && <BackLink to={phoneBack} within={backWithin} titled flush={false} className="md:hidden" />}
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
            {mark && <span data-mark className="ml-2 shrink-0 self-center text-muted-foreground md:-ml-1 print:hidden">{mark}</span>}
            {sheetLabel && (
              <button
                type="button"
                aria-label={sheetLabel}
                aria-haspopup="dialog"
                aria-expanded={openMobile}
                onClick={(event) => {
                  const end = event.currentTarget.closest("header")!.getBoundingClientRect().bottom;
                  document.documentElement.style.setProperty("--panel-top", `${end}px`);
                  setOpenMobile(true);
                }}
                // Stretched over the title: all of it opens the panel
                className="flex size-10 shrink-0 items-center justify-center rounded-lg after:absolute after:inset-0 md:hidden print:hidden"
              >
                <ChevronDown className={cn("size-[18px] transition-transform", openMobile && "rotate-180")} aria-hidden />
              </button>
            )}
            </div>
            {count !== undefined && <span data-count className="shrink-0 [@media_screen]:max-md:hidden text-sm text-muted-foreground tabular-nums">{count}</span>}
          </div>
        )}
        {children && (
          // On a phone they share one capsule
          <div className="ml-auto flex min-w-0 items-center max-md:rounded-full max-md:border max-md:bg-card max-md:not-has-[a,button]:hidden md:gap-2 max-md:[&_a]:rounded-full max-md:[&_button]:rounded-full print:hidden">
            {children}
          </div>
        )}
      </div>
    </header>
  );
}
