import {
  getActiveGames,
  getGameCount,
  getPreviouslyOwnedGames,
} from "@/lib/games";
import { getCollectionSettings, getLastSyncInfo } from "@/lib/collections";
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
  const [games, counts, settings, lastSync, uiPrefs, plays, previous] = await Promise.all([
    getActiveGames(visibility),
    getGameCount(visibility),
    getCollectionSettings(),
    getLastSyncInfo(),
    getServerUIPreferences(),
    // Play history is private
    currentUser ? getPlaySummaries() : null,
    // So is what was once owned
    currentUser ? getPreviouslyOwnedGames() : [],
  ]);

  return (
    <HomeClient
      games={toListGames(games, plays)}
      previousGames={toListGames(previous, plays)}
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
