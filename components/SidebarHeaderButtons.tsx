"use client";

import { X } from "lucide-react";

import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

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
