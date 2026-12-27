import { notFound } from "next/navigation";
import { getGameById } from "@/lib/games";
import { getManualLists } from "@/lib/collections";
import { getCurrentUser } from "@/lib/auth";
import { getGamePlaysPage } from "@/lib/plays";
import { getGameStats } from "@/lib/stats";
import { GameStats } from "@/components/GameStats";
import { GameDetailClient } from "./GameDetailClient";
import { getVisibility } from "@/lib/visibility";
import { getOwnership } from "@/lib/ownership";
import { OwnershipPanel } from "@/components/OwnershipPanel";
import { ShareTokenProvider } from "@/components/ShareTokenProvider";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}

export default async function GameDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { token } = await searchParams;

  const currentUser = await getCurrentUser();
  const visibility = await getVisibility(currentUser, token);

  // Play history is for logged-in users and list management for admins:
  // never serialize either to anyone else.
  const [game, lists, plays, stats, ownership] = await Promise.all([
    getGameById(id, visibility),
    currentUser?.role === "admin" ? getManualLists() : [],
    currentUser
      ? getGamePlaysPage({ gameId: id, limit: 5 })
      : { items: [], nextCursor: null, total: 0 },
    currentUser ? getGameStats(id) : null,
    // Notes and ownership history are private too
    currentUser ? getOwnership(id) : null,
  ]);

  // Missing and hidden games answer the same 404
  if (!game) notFound();

  return (
    <ShareTokenProvider token={currentUser ? null : (token ?? null)}>
      <GameDetailClient
        game={game}
        currentUser={currentUser ? {
          id: currentUser.id,
          name: currentUser.name,
          email: currentUser.email,
          role: currentUser.role,
        } : null}
        lists={lists}
        plays={plays}
        stats={stats && <GameStats stats={stats} />}
        ownership={
          ownership && (
            <OwnershipPanel
              gameId={id}
              ownership={ownership}
              canEdit={currentUser?.role === "admin"}
            />
          )
        }
      />
    </ShareTokenProvider>
  );
}
