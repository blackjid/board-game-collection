import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AskGameClient } from "@/components/ask/AskGameClient";
import { requireAskPage } from "@/lib/ask-page";
import { getChats, hasChats } from "@/lib/chats";
import { canManageCollection } from "@/lib/roles";
import { getGameRulebooks } from "@/lib/rulebooks";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Ask" };

export default async function AskGamePage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const user = await requireAskPage(`/ask/game/${gameId}`);
  const [found, chats, asked] = await Promise.all([
    getGameRulebooks(gameId),
    getChats(user.id, false, gameId),
    hasChats(user.id),
  ]);
  if (!found) notFound();
  return (
    <AskGameClient
      game={found.game}
      rulebooks={found.rulebooks}
      hasHouseRules={!!found.houseRules}
      chats={chats}
      isNew={!asked}
      canEdit={canManageCollection(user)}
    />
  );
}
