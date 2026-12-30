"use client";

import Link from "next/link";
import { roleLabel } from "@/lib/roles";
import { LogIn, LogOut, UserRound } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useLogOut } from "@/lib/use-log-out";
import { cn } from "@/lib/utils";

export interface NavUserProps {
  user: {
    id: string;
    name: string | null;
    email: string;
    role: string;
  } | null;
}

const ROW = "h-10 gap-2.5 rounded-lg px-2.5 font-medium text-muted-foreground";

export function NavUser({ user }: NavUserProps) {
  const logOut = useLogOut();

  // Show login button when not authenticated
  if (!user) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton className={ROW} render={<Link href="/login" />}>
              <LogIn />
              <span>Sign In</span>
            </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  const displayName = user.name || user.email.split("@")[0];
  const initials = displayName.charAt(0).toUpperCase();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton className={cn(ROW, "data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground")} />}>
              <Avatar className="size-6">
                <AvatarFallback className="bg-foreground/15 text-xs font-semibold">{initials}</AvatarFallback>
              </Avatar>
              <span className="truncate text-foreground">{displayName}</span>
            </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--anchor-width) min-w-64 rounded-lg"
            side="right"
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar>
                  <AvatarFallback className="bg-foreground/15 text-xs font-semibold">{initials}</AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{displayName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {user.email}
                  </span>
                </div>
                <span className="px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide bg-primary/20 text-warning rounded">
                  {roleLabel(user.role)}
                </span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuLinkItem render={<Link href="/profile" />}>
                <UserRound className="size-4" />
                Profile
              </DropdownMenuLinkItem>
            <DropdownMenuItem onClick={logOut}>
              <LogOut className="size-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
