"use client";

import { SidebarTrigger } from "@/components/ui/sidebar";

// The rows and group labels of both sidebars. 40px high on phones, for the finger
export const NAV_ITEM =
  "h-10 gap-2.5 rounded-lg px-2.5 font-medium text-muted-foreground max-md:data-[active=true]:bg-foreground/12 md:h-[34px]";
export const GROUP_LABEL =
  "h-auto px-2.5 pt-[18px] pb-1.5 text-[13px] font-normal text-muted-foreground";

/** A sidebar header's way to collapse it. A phone's panel closes with a tap beside it */
export function SidebarHeaderButtons() {
  // Shown on hover or focus of the header, which is "group/header"
  return (
    <SidebarTrigger className="hidden md:inline-flex [@media(hover:hover)]:opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100" />
  );
}
