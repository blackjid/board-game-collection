"use client";

import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { SkipLink } from "@/components/SkipLink";
import { SettingsSidebar } from "@/components/SettingsSidebar";
import { TabBar } from "@/components/TabBar";
import { ViewerContext } from "@/lib/signed-in";

interface SettingsLayoutClientProps {
  /** The signed-in user */
  viewer: { id: string; name: string | null; email: string };
  sidebarOpen?: boolean;
  children: React.ReactNode;
}

export function SettingsLayoutClient({
  viewer,
  sidebarOpen = true,
  children,
}: SettingsLayoutClientProps) {
  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <SkipLink />
      <SettingsSidebar />
      <SidebarInset id="content" tabIndex={-1} className="min-w-0">{children}</SidebarInset>
      {/* Admins only here */}
      <ViewerContext.Provider value={viewer.id}>
        <TabBar user={{ ...viewer, role: "admin" }} />
      </ViewerContext.Provider>
    </SidebarProvider>
  );
}
