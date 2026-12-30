"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { WaitingBadge } from "@/components/WaitingBadge";
import { navEntries } from "@/components/nav-entries";
import { cn } from "@/lib/utils";

/**
 * The sections, floating at the bottom of a phone. globals.css keeps room for it
 * (data-tab-bar). Places only, never actions. A game has its own action down
 * there, and the picker is full screen: neither has it. Visitors have one
 * section, so no bar.
 */
export function TabBar({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  if (!signedIn || /^\/(game|pick)(\/|$)/.test(pathname)) return null;

  // A list is one of the collection's
  const entries = navEntries(signedIn, pathname).map((entry) => ({
    ...entry,
    active: entry.active || (entry.href === "/" && pathname.startsWith("/lists/")),
  }));

  return (
    <div
      data-tab-bar
      // The content fades out under it; what is beside the bar can still be tapped
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-linear-to-t from-background/85 to-transparent px-4 pt-7 pb-(--bar-gap) md:hidden print:hidden"
    >
      {/* Leaves the corner to the page's round button */}
      <nav
        aria-label="Main"
        className="glass pointer-events-auto mr-[4.5rem] flex h-(--bar-height) max-w-60 rounded-full p-1"
      >
        {entries.map(({ href, short, Icon, active }) => (
          <Link
            key={short}
            href={href}
            aria-current={active ? (href === pathname ? "page" : "true") : undefined}
            className={cn(
              "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-xs font-medium",
              active ? "bg-foreground/12 text-foreground" : "text-foreground/80"
            )}
          >
            <Icon className="size-5" aria-hidden />
            {short}
            {href === "/plays" && <WaitingBadge compact className="absolute top-1 left-[calc(50%+0.375rem)]" />}
          </Link>
        ))}
      </nav>
    </div>
  );
}
