"use client";

import Link from "next/link";
import { CircleUserRound, MoreVertical } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { useSignedIn } from "@/lib/signed-in";

/** The last item of a section's "..." menu on a phone: wider windows have the sidebar's foot */
export function AccountItem({ alone = false }: { alone?: boolean }) {
  const { isMobile } = useSidebar();
  const signedIn = useSignedIn();
  if (!isMobile) return null;
  return (
    <>
      {!alone && <DropdownMenuSeparator />}
      <DropdownMenuLinkItem render={<Link href="/account" />}>
        <CircleUserRound className="size-4" />
        {signedIn ? "Account and settings" : "App settings"}
      </DropdownMenuLinkItem>
    </>
  );
}

/** For a section with no "..." menu of its own, so the account is always in the same place */
export function AccountMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="size-10 md:hidden" aria-label="More actions" />}
      >
        <MoreVertical className="size-[18px]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <AccountItem alone />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
