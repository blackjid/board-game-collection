import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ChatClient } from "@/components/ask/ChatClient";
import { requireAskPage } from "@/lib/ask-page";
import { openChat } from "@/lib/chats";
import { HttpError } from "@/lib/http-error";
import { canManageCollection } from "@/lib/roles";

export const dynamic = "force-dynamic";

// Not the question: it would be in the browser's history, open for others to see
export const metadata: Metadata = { title: "Ask" };

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireAskPage(`/ask/${id}`);
  const chat = await openChat(user.id, id).catch((error) => {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  });
  if (!chat) notFound();
  return <ChatClient key={chat.id} chat={chat} isAdmin={user.role === "admin"} canEdit={canManageCollection(user)} />;
}
