import { NextRequest, NextResponse } from "next/server";
import { apiRoute, check, checkLength, isOptionalText, isText, readJson } from "@/lib/api-route";
import { ask, askAgain } from "@/lib/chat-jobs";
import { requireAsker } from "@/lib/chat-route";
import { MAX_QUESTION_LENGTH } from "@/lib/chat-types";
import { getChats } from "@/lib/chats";

/** ?archived=1 for the archived ones */
export const GET = apiRoute("Failed to load the chats", async (request: NextRequest) => {
  const user = await requireAsker();
  const archived = request.nextUrl.searchParams.get("archived") === "1";
  return NextResponse.json({ chats: await getChats(user.id, archived) });
});

/**
 * Ask in a new chat, about `gameId` or all games, or in `chatId`; or with `retry`, the id of an answer that
 * failed, its question again. The answer comes from the chat's stream
 */
export const POST = apiRoute("Failed to ask", async (request: NextRequest) => {
  const user = await requireAsker();
  const { text, chatId, gameId, retry } = await readJson(request);
  check(isOptionalText(chatId, 100), "Invalid chat");
  check(isOptionalText(gameId, 50), "Invalid game");
  if (retry !== undefined) {
    check(isText(retry, 100) && chatId, "Invalid answer");
    return NextResponse.json(await askAgain(user.id, chatId, retry), { status: 202 });
  }

  checkLength(text, "A question", MAX_QUESTION_LENGTH);
  check(typeof text === "string" && text.trim(), "Write a question");

  return NextResponse.json(await ask(user.id, text.trim(), { chatId: chatId || undefined, gameId: gameId || undefined }), { status: 202 });
});
