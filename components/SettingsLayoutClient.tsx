"use client";

import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { SkipLink } from "@/components/SkipLink";
import { SettingsSidebar } from "@/components/SettingsSidebar";

interface SettingsLayoutClientProps {
  sidebarOpen?: boolean;
  children: React.ReactNode;
}

export function SettingsLayoutClient({
  sidebarOpen = true,
  children,
}: SettingsLayoutClientProps) {
  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <SkipLink />
      <SettingsSidebar />
      <SidebarInset id="content" tabIndex={-1} className="min-w-0">{children}</SidebarInset>
    </SidebarProvider>
  );
}
