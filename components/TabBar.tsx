"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CircleUserRound } from "lucide-react";

import { WaitingBadge } from "@/components/WaitingBadge";
import { navEntries } from "@/components/nav-entries";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn, displayInitial } from "@/lib/utils";

/**
 * The sections, floating at the bottom of a phone. globals.css keeps room for it
 * (data-tab-bar). Places only, never actions; the last is the account, with the
 * settings. A game has its own action down there, and the picker is full screen:
 * neither has it.
 */
export function TabBar({ user }: { user: { name: string | null; email: string } | null }) {
  const pathname = usePathname();
  const token = useSearchParams().get("token");
  // A share link has no way into the rest of the app
  if ((!user && token) || /^\/(game|pick)(\/|$)/.test(pathname)) return null;

  const entries = [
    ...navEntries(!!user, pathname).map(({ href, short, Icon, active }) => ({
      href,
      short,
      icon: <Icon className="size-5" aria-hidden />,
      // A list is one of the collection's
      active: active || (href === "/" && pathname.startsWith("/lists/")),
    })),
    {
      href: "/account",
      short: "Account",
      icon: user ? (
        <Avatar className="size-5" aria-hidden>
          <AvatarFallback className="bg-foreground/20 text-[11px] font-semibold">{displayInitial(user)}</AvatarFallback>
        </Avatar>
      ) : (
        <CircleUserRound className="size-5" aria-hidden />
      ),
      active: /^\/(account|profile|settings)(\/|$)/.test(pathname),
    },
  ];

  return (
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
        {entries.map(({ href, short, icon, active }) => (
          <Link
            key={short}
            href={href}
            aria-current={active ? (href === pathname ? "page" : "true") : undefined}
            className={cn(
              "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-xs font-medium",
              active ? "bg-foreground/12 text-foreground" : "text-foreground/80"
            )}
          >
            {icon}
            {short}
            {href === "/plays" && <WaitingBadge compact className="absolute top-1 left-[calc(50%+0.375rem)]" />}
          </Link>
        ))}
      </nav>
    </div>
  );
}
