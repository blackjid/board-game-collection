import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GameRulebooksClient } from "@/components/rulebooks/GameRulebooksClient";
import { requireRulebookPage } from "@/lib/ask-page";
import { getGameRulebooks } from "@/lib/rulebooks";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Rulebook" };

export default async function GameRulebooksPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  await requireRulebookPage(`/ask/rulebooks/${encodeURIComponent(gameId)}`);
  const data = await getGameRulebooks(gameId);
  if (!data) notFound();
  return <GameRulebooksClient {...data} />;
}
