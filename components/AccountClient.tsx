"use client";

import Link from "next/link";
import { ChevronRight, Download, LogIn, LogOut, Settings, UserRound } from "lucide-react";

import { useInstallApp } from "@/components/InstallApp";
import { PageHeader } from "@/components/PageHeader";
import { ThemeChoice } from "@/components/ThemeChoice";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { pageWidth } from "@/lib/page-width";
import { roleLabel } from "@/lib/roles";
import { useLogOut } from "@/lib/use-log-out";
import { cn, displayInitial, displayNameOf } from "@/lib/utils";

const ROW =
  "flex min-h-14 w-full items-center gap-3 border-b text-left text-[15px] font-medium [&_svg]:size-5 [&_svg]:text-muted-foreground";
const CHEVRON = "ml-auto size-4!";

export function AccountClient({ user }: { user: { name: string | null; email: string; role: string } | null }) {
  const app = useInstallApp();
  const logOut = useLogOut();
  const name = user && displayNameOf(user);

  return (
    <>
      <PageHeader title="Account" width="narrow" />
      <main className={cn(pageWidth("narrow"), "pt-2 pb-8")}>
        {user && name && (
          <div className="mb-4 flex items-center gap-3.5">
            <Avatar className="size-13">
              <AvatarFallback className="bg-foreground/12 text-xl font-semibold">
                {displayInitial(user)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{name}</p>
              <p className="truncate text-sm text-muted-foreground">
                {user.email} · {roleLabel(user.role)}
              </p>
            </div>
          </div>
        )}

        {user ? (
          <Link href="/profile" className={ROW}>
            <UserRound aria-hidden />
            Profile
            <ChevronRight className={CHEVRON} aria-hidden />
          </Link>
        ) : (
          <div className="mb-3 space-y-4">
            <p className="text-[15px] text-muted-foreground">
              Sign in to log plays and see the statistics. Accounts are made by whoever runs this site.
            </p>
            <Button className="h-12 w-full rounded-xl text-[15px]" render={<Link href="/login" />}>
              <LogIn aria-hidden />
              Sign in
            </Button>
          </div>
        )}
        {user?.role === "admin" && (
          <Link href="/settings" className={ROW}>
            <Settings aria-hidden />
            Settings
            <ChevronRight className={CHEVRON} aria-hidden />
          </Link>
        )}
        {app && (
          <button type="button" onClick={app.install} className={ROW}>
            <Download aria-hidden />
            Install app
          </button>
        )}
        {app?.steps}

        <h2 className="mt-7 mb-2.5 text-[15px] font-semibold">Theme</h2>
        <ThemeChoice className="[&>button]:flex-1" />

        {user && (
          <button type="button" onClick={logOut} className={cn(ROW, "mt-5 border-0")}>
            <LogOut aria-hidden />
            Sign out
          </button>
        )}
      </main>
    </>
  );
}
