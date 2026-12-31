/** Saved chats. Every function takes the owner: nobody reads another person's */
import prisma from "./prisma";
import type { Prisma } from "@prisma/client";
import { getAnswerGames, markedIds } from "./answer-games";
import type { AnswerStatus, ChatData, ChatMessageData, ChatSummary, OpenChat } from "./chat-types";
import { getDisplayImage } from "./game-data";
import { HttpError } from "./http-error";
import { getGameRulebooks } from "./rulebooks";

/** Left alone this long, a chat counts as archived. Nothing is deleted */
const ARCHIVE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const LISTED = 100;
const TITLE_LENGTH = 80;

const archiveLine = () => new Date(Date.now() - ARCHIVE_AFTER_MS);

const notFound = () => new HttpError("Chat not found", 404);

export const toMessage = (row: { id: string; role: string; text: string; status: string }): ChatMessageData => ({
  id: row.id,
  role: row.role as ChatMessageData["role"],
  text: row.text,
  status: row.status as AnswerStatus,
});

const withGame = {
  game: { select: { id: true, name: true, selectedThumbnail: true, image: true, thumbnail: true } },
} as const;
type Row = Prisma.ChatGetPayload<{ include: typeof withGame }>;

const toSummary = (row: Row): ChatSummary => ({
  id: row.id,
  title: row.title,
  game: row.game && { id: row.game.id, name: row.game.name, image: getDisplayImage(row.game) },
  activeAt: row.activeAt.toISOString(),
});

/** The latest first. With `gameId` only those about that game */
export async function getChats(userId: string, archived = false, gameId?: string): Promise<ChatSummary[]> {
  const line = archiveLine();
  const where: Prisma.ChatWhereInput = archived
    ? { OR: [{ archivedAt: { not: null } }, { activeAt: { lt: line } }] }
    : { archivedAt: null, activeAt: { gte: line } };
  const rows = await prisma.chat.findMany({
    where: { userId, gameId, ...where },
    include: withGame,
    orderBy: [{ activeAt: "desc" }, { id: "desc" }],
    take: LISTED,
  });
  return rows.map(toSummary);
}

export async function getChat(userId: string, id: string): Promise<ChatData> {
  const row = await prisma.chat.findFirst({
    where: { id, userId },
    include: { ...withGame, messages: { orderBy: { position: "asc" } } },
  });
  if (!row) throw notFound();
  return {
    ...toSummary(row),
    archived: row.archivedAt !== null || row.activeAt < archiveLine(),
    messages: row.messages.map(toMessage),
  };
}

/** With what its answers show of the games they name */
export async function openChat(userId: string, id: string): Promise<OpenChat> {
  const chat = await getChat(userId, id);
  const answers = chat.messages.filter(({ role }) => role === "assistant");
  const [games, rules] = await Promise.all([
    getAnswerGames(markedIds(...answers.map(({ text }) => text))),
    chat.game ? getGameRulebooks(chat.game.id) : null,
  ]);
  return { ...chat, games, rulebooks: rules?.rulebooks ?? [] };
}

/** Whether this person ever asked, as far as is still known */
export async function hasChats(userId: string): Promise<boolean> {
  return (await prisma.chat.findFirst({ where: { userId }, select: { id: true } })) !== null;
}

/** Bringing one back also counts as using it, or it would be archived again at once */
export async function archiveChat(userId: string, id: string, archived: boolean) {
  const { count } = await prisma.chat.updateMany({
    where: { id, userId },
    data: archived ? { archivedAt: new Date() } : { archivedAt: null, activeAt: new Date() },
  });
  if (!count) throw notFound();
}

export async function deleteChat(userId: string, id: string) {
  const { count } = await prisma.chat.deleteMany({ where: { id, userId } });
  if (!count) throw notFound();
}

const shorten = (text: string) => {
  const line = text.replace(/\s+/g, " ");
  // By character, so that an emoji is not cut in half
  const characters = [...line];
  return characters.length <= TITLE_LENGTH ? line : `${characters.slice(0, TITLE_LENGTH - 1).join("").trimEnd()}…`;
};

/**
 * Save a question and the empty answer to it: in the chat `chatId`, or in a new one,
 * about `gameId` or about all games.
 * One answer at a time for each person.
 */
export async function addQuestion(
  tx: Prisma.TransactionClient,
  userId: string,
  text: string,
  { chatId, gameId }: { chatId?: string; gameId?: string } = {}
) {
  const now = new Date();
  // A write first: it takes SQLite's lock, so what is read next stays true
  if (chatId) {
    const { count } = await tx.chat.updateMany({
      where: { id: chatId, userId },
      data: { activeAt: now, archivedAt: null },
    });
    if (!count) throw notFound();
  }
  if (!chatId && gameId && !(await tx.game.count({ where: { id: gameId } }))) throw new HttpError("Game not found", 404);
  const chat = chatId
    ? await tx.chat.findUniqueOrThrow({ where: { id: chatId } })
    : await tx.chat.create({ data: { userId, gameId, title: shorten(text), activeAt: now } });
  const { id } = chat;

  if (await tx.chatMessage.count({ where: { status: "running", chat: { userId } } })) {
    throw new HttpError("Wait for the answer to your last question, or stop it", 409);
  }
  const last = await tx.chatMessage.findFirst({ where: { chatId: id }, orderBy: { position: "desc" } });
  const position = (last?.position ?? -1) + 1;
  await tx.chatMessage.create({ data: { chatId: id, position, role: "user", text } });
  const answer = await tx.chatMessage.create({
    data: { chatId: id, position: position + 1, role: "assistant", text: "", status: "running" },
  });
  return { chatId: id, gameId: chat.gameId, answerId: answer.id };
}

/**
 * Take back the last question, whose answer failed, to ask it again. Answers its
 * text. Call it in the transaction that asks: refused, both stay as they were.
 */
export async function takeBackQuestion(tx: Prisma.TransactionClient, userId: string, chatId: string, answerId: string) {
  // A write first, as in addQuestion
  const { count } = await tx.chat.updateMany({ where: { id: chatId, userId }, data: { activeAt: new Date() } });
  if (!count) throw notFound();
  const [answer, question] = await tx.chatMessage.findMany({ where: { chatId }, orderBy: { position: "desc" }, take: 2 });
  if (answer?.id !== answerId || question?.role !== "user" || ["running", "done"].includes(answer.status)) {
    throw new HttpError("This answer cannot be tried again", 409);
  }
  await tx.chatMessage.deleteMany({ where: { id: { in: [answer.id, question.id] } } });
  return question.text;
}
