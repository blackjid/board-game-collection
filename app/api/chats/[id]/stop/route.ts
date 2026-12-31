import { NextRequest, NextResponse } from "next/server";
import { apiRoute } from "@/lib/api-route";
import { stopAnswer } from "@/lib/chat-jobs";
import { requireAsker } from "@/lib/chat-route";
import { getChat, openChat } from "@/lib/chats";

/** Ends the answer being written, if there is one; answers the chat as it is then */
export const POST = apiRoute(
  "Failed to stop the answer",
  async (_: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const user = await requireAsker();
    const { id } = await params;
    await getChat(user.id, id); // 404 for someone else's
    await stopAnswer(id);
    return NextResponse.json({ chat: await openChat(user.id, id) });
  }
);
