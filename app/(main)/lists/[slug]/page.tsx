import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cache } from "react";
import { getCollectionBySlug } from "@/lib/games";
import { getCurrentUser } from "@/lib/auth";
import { getServerUIPreferences } from "@/lib/cookies.server";
import { HomeClient } from "@/components/HomeClient";
import {
  canViewCollection,
  contributorAccess,
  getVisibility,
  isShareTokenValid,
  redactContributors,
} from "@/lib/visibility";
import { ShareTokenProvider } from "@/components/ShareTokenProvider";
import { toListGames } from "@/lib/game-data";
import { getPlaySummaries } from "@/lib/play-summary";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}

// Metadata and page need the same list: load it once per request
const loadList = cache(async (slug: string, token?: string) => {
  const currentUser = await getCurrentUser();
  const collection = await getCollectionBySlug(slug, await getVisibility(currentUser, token));
  return { currentUser, collection };
});

// Generate metadata with canonical URL
export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { token } = await searchParams;
  const { collection, currentUser } = await loadList(slug, token);

  if (!collection || !canViewCollection(collection, currentUser, token)) {
    return {
      title: "List Not Found",
    };
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "";
  const canonicalUrl = `${baseUrl}/lists/${slug}`;

  return {
    title: `${collection.name} | Board Game Collection`,
    description: collection.description || `${collection.gameCount} games in ${collection.name}`,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: collection.name,
      description: collection.description || `${collection.gameCount} games`,
      url: canonicalUrl,
      type: "website",
    },
  };
}

export default async function ListPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { token } = await searchParams;

  const [{ currentUser, collection }, uiPrefs] = await Promise.all([
    loadList(slug, token),
    getServerUIPreferences(),
  ]);

  if (!collection || !canViewCollection(collection, currentUser, token)) {
    notFound();
  }

  // Determine if this is a shared view (unauthenticated access via token)
  const viewToken =
    !currentUser && token && isShareTokenValid(collection, token) ? token : null;
  const isSharedView = viewToken !== null;

  return (
    <ShareTokenProvider token={viewToken}>
      <HomeClient
        games={toListGames(
          redactContributors(collection.games, contributorAccess(collection, currentUser, token)),
          // Play history is private
          currentUser ? await getPlaySummaries() : null
        )}
        totalGames={collection.gameCount}
        collectionName={collection.name}
        bggUsername={null}
        lastSyncedAt={null}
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
          shareToken: currentUser?.role === "admin" ? collection.shareToken : null,
          bggUsername: null,
          gameCount: collection.gameCount,
        }}
        initialViewMode={uiPrefs.viewMode}
        initialCardSize={uiPrefs.cardSize}
        isSharedView={isSharedView}
      />
    </ShareTokenProvider>
  );
}
