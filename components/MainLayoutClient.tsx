"use client";

import { usePathname } from "next/navigation";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { SkipLink } from "@/components/SkipLink";
import { AppSidebar, type CurrentUser } from "@/components/AppSidebar";
import { OfflineSupport } from "@/components/OfflineSupport";
import { TabBar } from "@/components/TabBar";
import type { SidebarCollection } from "@/lib/collections";
import { AskContext, ViewerContext } from "@/lib/signed-in";

interface MainLayoutClientProps {
  collections: SidebarCollection[];
  user: CurrentUser | null;
  /** Whether this person has "Ask" */
  ask?: boolean;
  sidebarOpen?: boolean;
  children: React.ReactNode;
}

export function MainLayoutClient({
  collections,
  user,
  ask,
  sidebarOpen = true,
  children,
}: MainLayoutClientProps) {
  // The solo picker and the join page are fullscreen: a sidebar under it could still be tabbed into
  const pathname = usePathname();
  const fullscreen = /^\/pick(\/join|\/lists\/[^/]+)?$/.test(pathname);

  return (
    <ViewerContext.Provider value={user?.id ?? null}>
    <AskContext.Provider value={!!ask}>
      <SidebarProvider defaultOpen={sidebarOpen}>
        <SkipLink />
        {/* No Suspense around it: a boundary hydrates after the provider's effects,
            so on phones it would disagree with the server markup (React #418) */}
        {!fullscreen && (
          <AppSidebar collections={collections} user={user} ask={ask} />
        )}
        <SidebarInset id="content" tabIndex={-1} className="min-w-0">
          <OfflineSupport viewer={user?.id ?? null} />
          {children}
        </SidebarInset>
        <TabBar user={user} ask={ask} />
      </SidebarProvider>
    </AskContext.Provider>
    </ViewerContext.Provider>
  );
}

