"use client";

import { X } from "lucide-react";

import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

// The rows and group labels of both sidebars. 40px high on phones, for the finger
export const NAV_ITEM =
  "h-10 gap-2.5 rounded-lg px-2.5 font-medium text-muted-foreground md:h-[34px]";
export const GROUP_LABEL =
  "h-auto px-2.5 pt-[18px] pb-1.5 text-[13px] font-normal text-muted-foreground";

/** A sidebar header's ways out: collapse on desktop, close on phones */
export function SidebarHeaderButtons() {
  const { setOpenMobile } = useSidebar();

  return (
    <>
      {/* Shown on hover or focus of the header, which is "group/header" */}
      <SidebarTrigger className="hidden md:inline-flex [@media(hover:hover)]:opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100" />
      <button
        onClick={() => setOpenMobile(false)}
        className="flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:hidden"
        aria-label="Close sidebar"
      >
        <X className="size-4" />
      </button>
    </>
  );
}
