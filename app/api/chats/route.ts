import { NextRequest, NextResponse } from "next/server";
import { apiRoute, check, checkLength, isOptionalText, readJson } from "@/lib/api-route";
import { ask } from "@/lib/chat-jobs";
import { requireAsker } from "@/lib/chat-route";
import { MAX_QUESTION_LENGTH } from "@/lib/chat-types";
import { getChats } from "@/lib/chats";

/** ?archived=1 for the archived ones */
export const GET = apiRoute("Failed to load the chats", async (request: NextRequest) => {
  const user = await requireAsker();
  const archived = request.nextUrl.searchParams.get("archived") === "1";
  return NextResponse.json({ chats: await getChats(user.id, archived) });
});

/** Ask in a new chat, or in `chatId`. The answer comes from its stream */
export const POST = apiRoute("Failed to ask", async (request: NextRequest) => {
  const user = await requireAsker();
  const { text, chatId } = await readJson(request);
  checkLength(text, "A question", MAX_QUESTION_LENGTH);
  check(typeof text === "string" && text.trim(), "Write a question");
  check(isOptionalText(chatId, 100), "Invalid chat");

  return NextResponse.json(await ask(user.id, text.trim(), chatId || undefined), { status: 202 });
});
