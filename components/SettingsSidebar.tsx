"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { useBack } from "@/lib/use-back";
import { settingsGroups } from "@/components/settings-sections";
import {
  GROUP_LABEL,
  NAV_ITEM,
  SidebarHeaderButtons,
} from "@/components/SidebarHeaderButtons";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

// ============================================================================
// Main SettingsSidebar Component
// ============================================================================

export function SettingsSidebar({ askEnabled }: { askEnabled: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isSettingsActive = pathname.startsWith("/settings");
  const currentSettingsSection = searchParams.get("section") || "general";

  const back = useBack({ href: "/", label: "Games" }, /^\/settings/);

  return (
    <Sidebar>
      {/* The way back to the app. A phone has no sidebar here: /settings lists the sections */}
      <SidebarHeader className="group/header flex-row items-center gap-1 px-3 pt-3.5 pb-2">
        <SidebarMenu className="min-w-0 flex-1">
          <SidebarMenuItem>
            <SidebarMenuButton className={NAV_ITEM} render={
                <Link
                  href={back.href}
                  onClick={back.onClick}
                />
              }
            >
              <ArrowLeft />
              <span>{back.label}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarHeaderButtons />
      </SidebarHeader>

      <SidebarContent className="gap-0" role="navigation" aria-label="Settings">
        {settingsGroups(askEnabled).map((group) => (
          <SidebarGroup key={group.label} className="px-3 py-0">
            <SidebarGroupLabel className={GROUP_LABEL}>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {group.sections.map((section) => {
                  const isActive = isSettingsActive && currentSettingsSection === section.id;
                  const href =
                    section.id === "general" ? "/settings" : `/settings?section=${section.id}`;

                  return (
                    <SidebarMenuItem key={section.id}>
                      <SidebarMenuButton
                        className={NAV_ITEM}
                        isActive={isActive}
                        render={<Link href={href} aria-current={isActive ? "page" : undefined} />}
                      >
                        <section.Icon className="size-4" />
                        <span>{section.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  );
}
