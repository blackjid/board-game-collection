import { NextRequest, NextResponse } from "next/server";
import { apiRoute, check, readJson } from "@/lib/api-route";
import { stopAnswer } from "@/lib/chat-jobs";
import { requireAsker } from "@/lib/chat-route";
import { archiveChat, deleteChat, openChat } from "@/lib/chats";

type Context = { params: Promise<{ id: string }> };

export const GET = apiRoute("Failed to load the chat", async (_: NextRequest, { params }: Context) => {
  const user = await requireAsker();
  return NextResponse.json({ chat: await openChat(user.id, (await params).id) });
});

export const PATCH = apiRoute("Failed to change the chat", async (request: NextRequest, { params }: Context) => {
  const user = await requireAsker();
  const { archived } = await readJson(request);
  check(typeof archived === "boolean", "archived must be true or false");
  await archiveChat(user.id, (await params).id, archived);
  return NextResponse.json({ success: true });
});

export const DELETE = apiRoute("Failed to delete the chat", async (_: NextRequest, { params }: Context) => {
  const user = await requireAsker();
  const { id } = await params;
  // First the row, which checks whose it is; then its answer has nowhere to be saved
  await deleteChat(user.id, id);
  await stopAnswer(id);
  return NextResponse.json({ success: true });
});
