import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { toListGame } from "@/lib/game-data";
import { getGameById } from "@/lib/games";
import { getListsOfGame, getManualLists, getSharedList } from "@/lib/collections";
import { getCurrentUser } from "@/lib/auth";
import { getGamePlaysPage } from "@/lib/plays";
import { getGameStats } from "@/lib/stats";
import { GameStats } from "@/components/GameStats";
import { GameDetailClient } from "./GameDetailClient";
import { getVisibility } from "@/lib/visibility";
import { canAsk } from "@/lib/ai-settings";
import { canManageCollection } from "@/lib/roles";
import { getGameRulebooks } from "@/lib/rulebooks";
import { getLoansOfGame } from "@/lib/loans";
import { getOwnership } from "@/lib/ownership";
import { OwnershipMenu, OwnershipPanel } from "@/components/OwnershipPanel";
import { ShareTokenProvider } from "@/components/ShareTokenProvider";
import { pageMetadata, summarize } from "@/lib/page-metadata";
import { withShareToken } from "@/lib/share";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}

// Metadata and page need the same game: load it once per request.
// Null when missing or hidden from this viewer.
const loadGame = cache(async (id: string, token?: string) => {
  const currentUser = await getCurrentUser();
  const game = await getGameById(id, await getVisibility(currentUser, token));
  return { currentUser, game };
});

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const { token } = await searchParams;
  const { game } = await loadGame(id, token);

  if (!game) return { title: "Game not found" };

  return pageMetadata({
    title: game.name,
    description: summarize(game.description),
    path: token ? undefined : `/game/${encodeURIComponent(game.id)}`,
    image: game.selectedThumbnail || game.image || game.thumbnail,
  });
}

export default async function GameDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { token } = await searchParams;

  const { currentUser, game } = await loadGame(id, token);

  // Missing and hidden games answer the same 404
  if (!game) notFound();

  const canManage = canManageCollection(currentUser);

  // Play history is for logged-in users and list management for those who may edit:
  // never serialize either to anyone else.
  const [lists, plays, stats, ownership, inLists, loans, rules, sharedList] = await Promise.all([
    canManage ? getManualLists() : [],
    currentUser
      ? getGamePlaysPage({ gameId: id, limit: 5 })
      : { items: [], nextCursor: null, total: 0 },
    currentUser ? getGameStats(id) : null,
    // Notes and ownership history are private too
    currentUser ? getOwnership(id) : null,
    currentUser ? getListsOfGame(id) : [],
    currentUser ? getLoansOfGame(id) : [],
    canAsk(currentUser).then((may) => (may ? getGameRulebooks(id) : null)),
    // A share-link visitor goes back to that list, not to the home page.
    // A repeated ?token= is an array, which opens nothing
    !currentUser && typeof token === "string" ? getSharedList(token) : null,
  ]);

  const openLoan = loans.find((loan) => !loan.returnedAt);
  const owned = !!ownership && !ownership.previouslyOwned;

  return (
    <ShareTokenProvider token={currentUser ? null : (token ?? null)}>
      <GameDetailClient
        game={game}
        parent={
          sharedList
            ? { label: sharedList.name, href: withShareToken(`/lists/${sharedList.slug}`, token!) }
            : undefined
        }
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
          currentUser && (
            <OwnershipPanel
              game={{ id: game.id, name: game.name }}
              ownership={ownership}
              lists={inLists}
              loans={loans}
              canEdit={canManage}
              rules={rules}
            />
          )
        }
        lentTo={openLoan?.to}
        ownershipMenu={
          canManage && (
            <OwnershipMenu
              game={{
                ...toListGame(game),
                // Owned means in the primary collection here, not in any list
                collections: owned ? game.collections : [],
                previouslyOwned: ownership?.previouslyOwned,
                lentTo: openLoan?.to,
              }}
              copy={{ ownership, loan: openLoan ?? null }}
            />
          )
        }
      />
    </ShareTokenProvider>
  );
}
