import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadList } from "@/lib/load-list";
import { pageMetadata } from "@/lib/page-metadata";
import { getServerUIPreferences } from "@/lib/cookies.server";
import { HomeClient } from "@/components/HomeClient";
import {
  contributorAccess,
  isShareTokenValid,
  redactContributors,
} from "@/lib/visibility";
import { ShareTokenProvider } from "@/components/ShareTokenProvider";
import { TabBar } from "@/components/TabBar";
import { toListGames } from "@/lib/game-data";
import { getOpenLoans } from "@/lib/loans";
import { getPlaySummaries } from "@/lib/play-summary";
import { canManageCollection, canShareCollection } from "@/lib/roles";
import { readRule, ruleSentence } from "@/lib/smart-list-rules";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { token } = await searchParams;
  const { collection } = await loadList(slug, token);

  if (!collection) return { title: "List Not Found" };

  return pageMetadata({
    title: collection.name,
    description: collection.description || `${collection.gameCount} games in ${collection.name}`,
    // A list opened by token may not be readable at its plain address
    path: token ? undefined : `/lists/${slug}`,
  });
}

export default async function ListPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { token } = await searchParams;

  const [{ currentUser, collection }, uiPrefs] = await Promise.all([
    loadList(slug, token),
    getServerUIPreferences(),
  ]);

  if (!collection) {
    notFound();
  }

  // Determine if this is a shared view (unauthenticated access via token)
  const viewToken =
    !currentUser && token && isShareTokenValid(collection, token) ? token : null;
  const isSharedView = viewToken !== null;
  const canManage = canManageCollection(currentUser);
  const isSmart = collection.type === "automatic";
  const rule = isSmart ? readRule(collection.autoRuleType, collection.autoRuleConfig) : null;
  const brokenRule = isSmart && !rule;

  return (
    <ShareTokenProvider token={viewToken}>
      <HomeClient
        games={toListGames(
          redactContributors(collection.games, contributorAccess(collection, currentUser, token)),
          // Play history is private, and so is who has a game
          currentUser ? await getPlaySummaries() : null,
          currentUser ? await getOpenLoans() : null
        )}
        totalGames={collection.gameCount}
        collectionName={collection.name}
        currentUser={
          currentUser
            ? {
                id: currentUser.id,
                name: currentUser.name,
                email: currentUser.email,
                role: currentUser.role,
              }
            : null
        }
        selectedCollection={{
          id: collection.id,
          name: collection.name,
          slug: collection.slug,
          description: collection.description,
          type: collection.type,
          isPrimary: collection.isPrimary,
          isPublic: collection.isPublic,
          isLocked: canManage && collection.isLocked,
          isWishlist: collection.isWishlist,
          shareToken: canShareCollection(currentUser, collection) ? collection.shareToken : null,
          autoRuleType: collection.autoRuleType,
          autoRuleConfig: canManage ? collection.autoRuleConfig : null,
          gameCount: collection.gameCount,
        }}
        initialViewMode={uiPrefs.viewMode}
        initialCardSize={uiPrefs.cardSize}
        isSharedView={isSharedView}
        ruleText={rule ? ruleSentence(rule) : undefined}
        notice={
          canManage && brokenRule
            ? "This smart list's rule cannot be read, so it is empty. Edit the list to choose a new one."
            : undefined
        }
      />
      <TabBar signedIn={!!currentUser} />
    </ShareTokenProvider>
  );
}
