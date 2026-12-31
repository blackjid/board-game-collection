"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { MoreMenu, type BarUser } from "@/components/MoreMenu";
import { PageSearch } from "@/components/PageSearch";
import { WaitingBadge } from "@/components/WaitingBadge";
import { navEntries } from "@/components/nav-entries";
import { cn } from "@/lib/utils";

/**
 * The sections, floating at the bottom of a phone. globals.css keeps room for it
 * (data-tab-bar). Places only, and "More" for what is about the reader and the
 * app. Beside it every page has the search. A game has its own action down there,
 * a chat has the field to ask in, the picker is full screen, and profile and settings are read and filled in: a
 * way back is all they need. None of them has it.
 */
export function TabBar({ user, ask }: { user: BarUser | null; ask?: boolean }) {
  const pathname = usePathname();
  const token = useSearchParams().get("token");
  // A share link has no way into the rest of the app
  if ((!user && token) || /^\/((game|pick|profile|settings)(\/|$)|ask\/(?!archived$|rulebooks(\/|$)))/.test(pathname)) return null;

  const entries = navEntries(!!user, pathname, ask).map(({ href, short, Icon, active }) => ({
    href,
    short,
    Icon,
    // A list is one of the collection's
    active: active || (href === "/" && pathname.startsWith("/lists/")),
  }));
  const place = (active: boolean) =>
    cn(
      "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-xs font-medium",
      active ? "bg-foreground/12 text-foreground" : "text-foreground/80"
    );
  // Lists of games search themselves
  const ownSearch = pathname === "/" || pathname.startsWith("/lists/");

  return (
    <>
      <div
        data-tab-bar
        // The content fades out under it; what is beside the bar can still be tapped
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-linear-to-t from-background/85 to-transparent px-4 pt-7 pb-(--bar-gap) md:hidden print:hidden"
      >
        {/* Leaves the corner to the page's round button */}
        <nav
          aria-label="Main"
          className={cn(
            "glass pointer-events-auto mr-[4.5rem] flex h-(--bar-height) rounded-full p-1",
            user ? "max-w-76" : "max-w-40"
          )}
        >
          {entries.map(({ href, short, Icon, active }) => (
            <Link
              key={short}
              href={href}
              aria-current={active ? (href === pathname ? "page" : "true") : undefined}
              className={place(active)}
            >
              <Icon className="size-5" aria-hidden />
              {short}
              {href === "/plays" && <WaitingBadge compact className="absolute top-1 left-[calc(50%+0.375rem)]" />}
            </Link>
          ))}
          <MoreMenu user={user} className={place(false)} />
        </nav>
      </div>
      {!ownSearch && <PageSearch key={pathname} withPlays={pathname === "/plays"} />}
    </>
  );
}
