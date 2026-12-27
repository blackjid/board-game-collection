"use client";

import { usePathname } from "next/navigation";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { SkipLink } from "@/components/SkipLink";
import { AppSidebar, type CurrentUser } from "@/components/AppSidebar";
import type { SidebarCollection } from "@/lib/collections";
import { SignedInContext } from "@/lib/signed-in";

interface MainLayoutClientProps {
  collections: SidebarCollection[];
  allGamesCount: number;
  user: CurrentUser | null;
  sidebarOpen?: boolean;
  children: React.ReactNode;
}

export function MainLayoutClient({
  collections,
  allGamesCount,
  user,
  sidebarOpen = true,
  children,
}: MainLayoutClientProps) {
  // The solo picker and the join page are fullscreen: a sidebar under it could still be tabbed into
  const fullscreen = /^\/pick(\/join|\/lists\/[^/]+)?$/.test(usePathname());

  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <SkipLink />
      {/* No Suspense around it: a boundary hydrates after the provider's effects,
          so on phones it would disagree with the server markup (React #418) */}
      {!fullscreen && (
        <AppSidebar collections={collections} allGamesCount={allGamesCount} user={user} />
      )}
      <SidebarInset id="content" tabIndex={-1} className="min-w-0">
        <SignedInContext.Provider value={!!user}>{children}</SignedInContext.Provider>
      </SidebarInset>
    </SidebarProvider>
  );
}

