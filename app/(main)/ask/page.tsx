import type { Metadata } from "next";

import { AskClient } from "@/components/ask/AskClient";
import { requireAskPage } from "@/lib/ask-page";
import { getExampleQuestions } from "@/lib/ask-examples";
import { getChats, hasChats } from "@/lib/chats";
import { canManageCollection } from "@/lib/roles";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Ask" };

export default async function AskPage() {
  const user = await requireAskPage("/ask");
  const [chats, examples, asked] = await Promise.all([
    getChats(user.id),
    getExampleQuestions(user.id),
    hasChats(user.id),
  ]);
  return <AskClient chats={chats} examples={examples} isNew={!asked} canEdit={canManageCollection(user)} />;
}
