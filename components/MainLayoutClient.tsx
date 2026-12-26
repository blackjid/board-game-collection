"use client";

import { usePathname } from "next/navigation";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar, type CurrentUser } from "@/components/AppSidebar";
import type { SidebarCollection } from "@/lib/games";

interface MainLayoutClientProps {
  collections: SidebarCollection[];
  allGamesCount: number;
  user: CurrentUser | null;
  children: React.ReactNode;
}

export function MainLayoutClient({
  collections,
  allGamesCount,
  user,
  children,
}: MainLayoutClientProps) {
  // The solo picker and the join page are fullscreen: a sidebar under it could still be tabbed into
  const fullscreen = /^\/pick(\/join|\/lists\/[^/]+)?$/.test(usePathname());

  return (
    <SidebarProvider defaultOpen={true}>
      {/* No Suspense around it: a boundary hydrates after the provider's effects,
          so on phones it would disagree with the server markup (React #418) */}
      {!fullscreen && (
        <AppSidebar collections={collections} allGamesCount={allGamesCount} user={user} />
      )}
      <SidebarInset>{children}</SidebarInset>
    </SidebarProvider>
  );
}

