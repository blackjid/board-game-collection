import type { Metadata } from "next";

import { RulebooksClient } from "@/components/rulebooks/RulebooksClient";
import { requireRulebookPage } from "@/lib/ask-page";
import { getRulebookGames } from "@/lib/rulebooks";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Rulebooks" };

export default async function RulebooksPage() {
  await requireRulebookPage("/ask/rulebooks");
  return <RulebooksClient games={await getRulebookGames()} />;
}
