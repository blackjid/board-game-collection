"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Play } from "lucide-react";

import { WaitingBadge } from "@/components/WaitingBadge";
import { navEntries } from "@/components/nav-entries";
import { useShareToken } from "@/components/ShareTokenProvider";
import { withShareToken } from "@/lib/share";
import { cn } from "@/lib/utils";

/**
 * The sections at the bottom of a phone. globals.css keeps room for it (data-tab-bar).
 * A game has its own action down there, and the picker is full screen: neither has it.
 * A list page renders its own, inside the share token it has checked.
 */
export function TabBar({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  // A share-link visitor has only the list they were sent: stay with it
  const token = useShareToken();
  if (/^\/(game|pick)(\/|$)/.test(pathname)) return null;

  const list = pathname.startsWith("/lists/") ? pathname.slice("/lists/".length) : null;
  const [games, ...rest] = navEntries(signedIn, pathname);
  const tabs = [
    {
      ...games,
      href: token ? withShareToken(pathname, token) : games.href,
      active: games.active || !!list,
    },
    {
      // From a list, pick from that list
      href: list ? withShareToken(`/pick/lists/${list}`, token) : "/pick",
      short: "Pick",
      Icon: Play,
      active: false,
    },
    ...rest,
  ];

  return (
    <nav
      aria-label="Main"
      data-tab-bar
      className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-card px-[max(0.5rem,env(safe-area-inset-left))] pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      {tabs.map(({ href, short, Icon, active }) => (
        <Link
          key={short}
          href={href}
          aria-current={active ? (href.split("?")[0] === pathname ? "page" : "true") : undefined}
          className={cn(
            "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-medium -outline-offset-2 short:h-11 short:flex-row short:gap-2",
            active ? "text-foreground" : "text-muted-foreground"
          )}
        >
          <Icon className="size-5" aria-hidden />
          {short}
          {href === "/plays" && <WaitingBadge compact className="absolute top-1.5 left-[calc(50%+0.375rem)] short:static" />}
        </Link>
      ))}
    </nav>
  );
}
