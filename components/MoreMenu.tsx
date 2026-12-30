"use client";

import Link from "next/link";
import { useTheme } from "next-themes";
import { Download, LogIn, LogOut, Monitor, Moon, MoreVertical, Settings, Sun, UserRound } from "lucide-react";

import { useInstallApp } from "@/components/InstallApp";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { roleLabel } from "@/lib/roles";
import { useLogOut } from "@/lib/use-log-out";
import { displayInitial, displayNameOf } from "@/lib/utils";

export interface BarUser {
  name: string | null;
  email: string;
  role: string;
}

const THEMES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

/**
 * The last place in a phone's bar: what is about the reader and the app, as the
 * sidebar's foot on wider windows. New pages without a place of their own go here.
 */
export function MoreMenu({ user, active, className }: { user: BarUser | null; active: boolean; className: string }) {
  const { theme, setTheme } = useTheme();
  const app = useInstallApp();
  const logOut = useLogOut();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-current={active ? "true" : undefined} className={className}>
          <MoreVertical className="size-5" aria-hidden />
          More
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" sideOffset={12} className="w-66">
          {user && (
            <>
              <DropdownMenuLabel className="flex items-center gap-3 px-3 py-2 font-normal">
                <Avatar className="size-9">
                  <AvatarFallback className="bg-foreground/15 text-sm font-semibold">{displayInitial(user)}</AvatarFallback>
                </Avatar>
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold">{displayNameOf(user)}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{roleLabel(user.role)}</span>
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuLinkItem render={<Link href="/profile" />}>
                <UserRound className="size-4" />
                Profile
              </DropdownMenuLinkItem>
            </>
          )}
          {!user && (
            <DropdownMenuLinkItem render={<Link href="/login" />}>
              <LogIn className="size-4" />
              Sign in
            </DropdownMenuLinkItem>
          )}
          {user?.role === "admin" && (
            <DropdownMenuLinkItem render={<Link href="/settings" />}>
              <Settings className="size-4" />
              Settings
            </DropdownMenuLinkItem>
          )}
          {app && (
            <DropdownMenuItem onClick={app.install}>
              <Download className="size-4" />
              Install app
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuLabel aria-hidden className="px-3 pt-1 pb-1.5 text-[13px] font-normal text-muted-foreground">
            Theme
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            aria-label="Theme"
            value={theme}
            onValueChange={setTheme}
            className="grid grid-cols-3 gap-1"
          >
            {THEMES.map(({ value, label, Icon }) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                // Stays open: the choice shows at once
                closeOnClick={false}
                className="min-h-15 flex-col justify-center gap-1 px-0 text-xs font-medium data-checked:bg-foreground/12 max-md:gap-1 max-md:px-0 max-md:text-xs [&>span:first-child]:hidden"
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {user && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={logOut}>
                <LogOut className="size-4" />
                Sign out
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {app?.steps}
    </>
  );
}
