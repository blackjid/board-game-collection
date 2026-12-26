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
import { toListGame } from "@/lib/game-data";

export const dynamic = "force-dynamic";

export default async function Home() {
  const currentUser = await getCurrentUser();
  const visibility = await getVisibility(currentUser);

  // Fetch data in parallel
  const [games, counts, settings, lastSync, uiPrefs] = await Promise.all([
    getActiveGames(visibility),
    getGameCount(visibility),
    getCollectionSettings(),
    getLastSyncInfo(),
    getServerUIPreferences(),
  ]);

  return (
    <HomeClient
      games={games.map(toListGame)}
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
