"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Settings,
  User,
  Play,
  Info,
  UsersRound,
  MapPin,
  Database,
} from "lucide-react";

import { useBack } from "@/lib/use-back";
import { BggIcon } from "@/components/BggIcon";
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
  useSidebar,
} from "@/components/ui/sidebar";

// ============================================================================
// Settings Sections Configuration
// ============================================================================

const SETTINGS_GROUPS = [
  {
    label: "Collection",
    sections: [
      { id: "general", label: "General", Icon: Settings },
      { id: "boardgamegeek", label: "BoardGameGeek", Icon: BggIcon },
      { id: "data", label: "Data", Icon: Database },
    ],
  },
  {
    label: "People and places",
    sections: [
      { id: "players", label: "Players", Icon: UsersRound },
      { id: "users", label: "Users", Icon: User },
      { id: "locations", label: "Locations", Icon: MapPin },
    ],
  },
  {
    label: "App",
    sections: [
      { id: "sessions", label: "Pick sessions", Icon: Play },
      { id: "about", label: "About", Icon: Info },
    ],
  },
];

// ============================================================================
// Main SettingsSidebar Component
// ============================================================================

export function SettingsSidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { setOpenMobile } = useSidebar();

  const isSettingsActive = pathname.startsWith("/settings");
  const currentSettingsSection = searchParams.get("section") || "general";

  const back = useBack({ href: "/", label: "Games" }, /^\/settings/);

  const handleItemClick = () => {
    setOpenMobile(false);
  };

  return (
    <Sidebar mobileTitle="Settings sections">
      {/* The way back to the app */}
      <SidebarHeader className="group/header flex-row items-center gap-1 px-3 pt-3.5 pb-2">
        <SidebarMenu className="min-w-0 flex-1">
          <SidebarMenuItem>
            <SidebarMenuButton className={NAV_ITEM} render={
                <Link
                  href={back.href}
                  onClick={(event) => {
                    handleItemClick();
                    back.onClick?.(event);
                  }}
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

      <SidebarContent className="gap-0 max-md:pb-[max(0.875rem,env(safe-area-inset-bottom))]" role="navigation" aria-label="Settings">
        {SETTINGS_GROUPS.map((group) => (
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
                        render={<Link href={href} onClick={handleItemClick} aria-current={isActive ? "page" : undefined} />}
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
