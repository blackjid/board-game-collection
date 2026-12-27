"use client";

import Link from "next/link";
import { roleLabel } from "@/lib/roles";
import { useRouter } from "next/navigation";
import { ChevronsUpDown, LogIn, LogOut, UserRound } from "lucide-react";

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
  useSidebar,
} from "@/components/ui/sidebar";
import { apiFetch } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";

export interface NavUserProps {
  user: {
    id: string;
    name: string | null;
    email: string;
    role: string;
  } | null;
}

export function NavUser({ user }: NavUserProps) {
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();

  // Show login button when not authenticated
  if (!user) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" className="bg-primary/10 hover:bg-primary/20 border border-primary/20" render={<Link href="/login" onClick={() => isMobile && setOpenMobile(false)} />}>
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/20">
                <LogIn className="size-4 text-primary" />
              </div>
              <span className="font-medium">Sign In</span>
            </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  const displayName = user.name || user.email.split("@")[0];
  const initials = displayName.charAt(0).toUpperCase();

  const handleLogout = async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (error) {
      toastError(error, "Sign out failed");
      return;
    }
    router.refresh();
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground" />}>
              <Avatar className="size-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600">
                <AvatarFallback className="rounded-lg bg-transparent text-stone-950 font-bold">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{displayName}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {user.email}
                </span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--anchor-width) min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar className="size-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600">
                  <AvatarFallback className="rounded-lg bg-transparent text-stone-950 font-bold">
                    {initials}
                  </AvatarFallback>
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
            <DropdownMenuLinkItem render={<Link href="/profile" onClick={() => isMobile && setOpenMobile(false)} />}>
                <UserRound className="size-4" />
                Profile
              </DropdownMenuLinkItem>
            <DropdownMenuItem onClick={handleLogout}>
              <LogOut className="size-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
