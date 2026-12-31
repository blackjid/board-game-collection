import { PlayerPieceProvider } from "@/components/PlayerPiece";
import { getCollections, getPrimaryCollection } from "@/lib/collections";
import { canAsk } from "@/lib/ai-settings";
import { getCurrentUser } from "@/lib/auth";
import { getSidebarOpen } from "@/lib/cookies.server";
import { MainLayoutClient } from "@/components/MainLayoutClient";
import { canManageCollection, canShareCollection } from "@/lib/roles";
import { DEFAULT_PIECE, isPlayerPiece } from "@/lib/player-piece";
import { canViewCollection } from "@/lib/visibility";

export const dynamic = "force-dynamic";

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const currentUser = await getCurrentUser();
  const [collections, primary, ask] = await Promise.all([
    getCollections(),
    getPrimaryCollection({ select: { playerPiece: true } }),
    canAsk(currentUser),
  ]);
  const piece = isPlayerPiece(primary?.playerPiece) ? primary.playerPiece : DEFAULT_PIECE;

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
      isLocked: canManageCollection(currentUser) && c.isLocked,
      isWishlist: c.isWishlist,
      autoRuleType: c.autoRuleType,
      autoRuleConfig: canManageCollection(currentUser) ? c.autoRuleConfig : null,
      gameCount: c.gameCount,
      cover: c.type === "manual" && !c.isPrimary ? (c.previewImages[0] ?? null) : null,
      shareToken: canShareCollection(currentUser, c) ? c.shareToken : null,
    }));

  return (
    <MainLayoutClient
      sidebarOpen={await getSidebarOpen()}
      collections={visibleCollections}
      ask={ask}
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
      <PlayerPieceProvider value={piece}>{children}</PlayerPieceProvider>
    </MainLayoutClient>
  );
}
