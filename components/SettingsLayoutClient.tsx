"use client";

import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { SettingsSidebar } from "@/components/SettingsSidebar";

interface SettingsLayoutClientProps {
  children: React.ReactNode;
}

export function SettingsLayoutClient({
  children,
}: SettingsLayoutClientProps) {
  return (
    <SidebarProvider defaultOpen={true}>
      <SettingsSidebar />
      <SidebarInset>{children}</SidebarInset>
    </SidebarProvider>
  );
}
