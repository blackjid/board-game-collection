import { getGameCount } from "@/lib/games";
import { getCollections } from "@/lib/collections";
import { getCurrentUser } from "@/lib/auth";
import { getSidebarOpen } from "@/lib/cookies.server";
import { MainLayoutClient } from "@/components/MainLayoutClient";
import { canManageCollection, canShareCollection } from "@/lib/roles";
import { canViewCollection, getVisibility } from "@/lib/visibility";

export const dynamic = "force-dynamic";

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Fetch sidebar data in parallel
  const currentUser = await getCurrentUser();
  const [collections, counts] = await Promise.all([
    getCollections(),
    getVisibility(currentUser).then(getGameCount),
  ]);

  // Props are serialized to the browser: send only what the sidebar renders.
  // Share tokens are secrets, for those who manage sharing.
  const visibleCollections = collections
    .filter((c) => canViewCollection(c, currentUser))
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      type: c.type,
      isPrimary: c.isPrimary,
      isPublic: c.isPublic,
      autoRuleType: c.autoRuleType,
      autoRuleConfig: canManageCollection(currentUser) ? c.autoRuleConfig : null,
      gameCount: c.gameCount,
      shareToken: canShareCollection(currentUser, c) ? c.shareToken : null,
    }));

  return (
    <MainLayoutClient
      sidebarOpen={await getSidebarOpen()}
      collections={visibleCollections}
      allGamesCount={counts.active}
      user={
        currentUser
          ? {
              id: currentUser.id,
              name: currentUser.name,
              email: currentUser.email,
              role: currentUser.role,
            }
          : null
      }
    >
      {children}
    </MainLayoutClient>
  );
}
