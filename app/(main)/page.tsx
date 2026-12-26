import {
  getActiveGames,
  getGameCount,
  getCollectionSettings,
  getLastSyncInfo,
} from "@/lib/games";
import { getCurrentUser } from "@/lib/auth";
import { getServerUIPreferences } from "@/lib/cookies.server";
import { HomeClient } from "@/components/HomeClient";
import { getVisibility } from "@/lib/visibility";
import { toListGames } from "@/lib/game-data";
import { getPlaySummaries } from "@/lib/play-summary";

export const dynamic = "force-dynamic";

export default async function Home() {
  const currentUser = await getCurrentUser();
  const visibility = await getVisibility(currentUser);

  // Fetch data in parallel
  const [games, counts, settings, lastSync, uiPrefs, plays] = await Promise.all([
    getActiveGames(visibility),
    getGameCount(visibility),
    getCollectionSettings(),
    getLastSyncInfo(),
    getServerUIPreferences(),
    // Play history is private
    currentUser ? getPlaySummaries() : null,
  ]);

  return (
    <HomeClient
      games={toListGames(games, plays)}
      totalGames={counts.active}
      collectionName={settings.collectionName}
      bggUsername={currentUser ? settings.bggUsername : null}
      lastSyncedAt={(currentUser && lastSync.syncedAt?.toISOString()) || null}
      currentUser={currentUser ? {
        id: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.role,
      } : null}
      selectedCollection={null}
      initialViewMode={uiPrefs.viewMode}
      initialCardSize={uiPrefs.cardSize}
    />
  );
}
