/**
 * Writes the answers. A job belongs to the server, not to the request that began
 * it: it goes on when the reader's phone locks, and anyone of the reader's
 * devices can follow it. Only stopping, a time limit or a shutdown ends it early.
 */
import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { getAskSettings } from "./ai-settings";
import { releaseUsage, reserveUsage, settleUsage } from "./ai-usage";
import {
  getChatProvider,
  NotBilledError,
  type ChatProvider,
  type ProviderEvent,
  type ProviderRequest,
} from "./chat-provider";
import { addQuestion, toMessage } from "./chats";
import type { AnswerEvent, AnswerStatus, ChatMessageData } from "./chat-types";
import { HttpError } from "./http-error";

const MAX_OUTPUT_TOKENS = 4000;
/** Earlier messages that go along with a question */
const HISTORY = 20;
const SAVE_EVERY_MS = 1000;
const SAVE_TRIES = 3;
const TIME_LIMIT_MS = 5 * 60 * 1000;

type Listener = (event: AnswerEvent) => void;

interface Job {
  userId: string;
  chatId: string;
  message: ChatMessageData;
  /** Its reason is the status the answer ends with */
  abort: AbortController;
  listeners: Set<Listener>;
  finished: Promise<void>;
  finish: () => void;
}

// One set in the process (see AGENTS.md on process-wide state)
const globalForChats = globalThis as unknown as { chatJobs?: { jobs: Map<string, Job>; closing: boolean } };
/** By chat */
const state = (globalForChats.chatJobs ??= { jobs: new Map(), closing: false });

/** More than any text makes in practice: a token is about four letters, rarely under two bytes */
const mostTokens = (texts: string[]) =>
  Math.ceil(texts.reduce((sum, text) => sum + Buffer.byteLength(text) / 2 + 10, 0));

async function getHistory(tx: Prisma.TransactionClient, chatId: string): Promise<ProviderRequest["messages"]> {
  const rows = await tx.chatMessage.findMany({
    where: { chatId },
    orderBy: { position: "desc" },
    take: HISTORY,
  });
  return rows
    .reverse()
    .map(toMessage)
    .filter(({ text }) => text)
    .map(({ role, text }) => ({ role, text }));
}

function assertOpen() {
  if (state.closing) throw new HttpError("The server is restarting. Try again in a minute.", 503);
}

/**
 * Save the question and begin its answer. A limit, a second question at once or a
 * shutdown refuses it, and then nothing of it stays.
 */
export async function ask(userId: string, text: string, chatId?: string): Promise<{ chatId: string }> {
  assertOpen();
  const provider = getChatProvider();
  const { model, ...limits } = await getAskSettings();

  let job: Job | undefined;
  try {
    const { usageId, messages } = await prisma.$transaction(async (tx) => {
      const added = await addQuestion(tx, userId, chatId, text);
      const messages = await getHistory(tx, added.chatId);
      const most = { input: mostTokens(messages.map((message) => message.text)), output: MAX_OUTPUT_TOKENS };
      const usageId = await reserveUsage(
        { userId, questionId: added.answerId, tokens: most, settings: { model, ...limits } },
        tx
      );
      // The job is there before anyone can see its message, so stopping,
      // deleting and the shutdown always find it
      assertOpen();
      job = newJob(userId, added.chatId, added.answerId);
      state.jobs.set(job.chatId, job);
      return { usageId, messages };
    });
    const started = job!;
    void run(started, usageId, provider, {
      model,
      messages,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      signal: started.abort.signal,
    });
    return { chatId: started.chatId };
  } catch (error) {
    if (job) forget(job);
    throw error;
  }
}

function newJob(userId: string, chatId: string, answerId: string): Job {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => (finish = resolve));
  return {
    userId,
    chatId,
    message: { id: answerId, role: "assistant", text: "", status: "running" },
    abort: new AbortController(),
    listeners: new Set(),
    finished,
    finish,
  };
}

function forget(job: Job) {
  if (state.jobs.get(job.chatId) === job) state.jobs.delete(job.chatId);
  job.finish();
}

/** Rejects when the signal aborts, for a provider that does not notice */
function whenAborted(signal: AbortSignal): Promise<never> {
  const aborted = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  aborted.catch(() => {});
  return aborted;
}

/** Never throws */
async function run(job: Job, usageId: string, provider: ChatProvider, request: ProviderRequest) {
  const { message, abort } = job;
  const tell = (event: AnswerEvent) => job.listeners.forEach((listener) => listener(event));
  // Many: the chat may be gone by now
  const save = (data: { text: string; status?: AnswerStatus }) =>
    prisma.chatMessage.updateMany({ where: { id: message.id }, data });

  const timer = setTimeout(() => abort.abort("failed" satisfies AnswerStatus), TIME_LIMIT_MS);
  timer.unref();
  let status: AnswerStatus = "failed";
  let billed = true;
  let savedAt = Date.now();
  let events: AsyncIterator<ProviderEvent> | undefined;
  try {
    if (abort.signal.aborted) {
      billed = false;
      throw abort.signal.reason;
    }
    const aborted = whenAborted(abort.signal);
    events = provider.answer(request)[Symbol.asyncIterator]();
    for (;;) {
      const next = await Promise.race([events.next(), aborted]);
      if (next.done) break;
      const event = next.value;
      if (event.type === "end") {
        status = event.reason;
        await settleUsage(usageId, request.model, event.tokens);
        break;
      }
      message.text += event.text;
      tell({ type: "text", text: event.text });
      if (Date.now() - savedAt >= SAVE_EVERY_MS) {
        savedAt = Date.now();
        // Only in case of a crash: the end saves it all again
        await save({ text: message.text }).catch((error) => console.error("[Ask] Not saved on the way:", error));
      }
    }
  } catch (error) {
    if (abort.signal.aborted) {
      status = abort.signal.reason as AnswerStatus;
    } else {
      if (error instanceof NotBilledError) billed = false;
      console.error(`[Ask] An answer failed: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown"}`);
      // The provider may still be writing
      abort.abort("failed" satisfies AnswerStatus);
    }
  }
  clearTimeout(timer);
  // Not awaited: a provider that hangs must not hold the answer open
  void Promise.resolve(events?.return?.()).catch(() => {});
  if (!billed) {
    await releaseUsage(usageId).catch((error) => console.error("[Ask] Usage not released:", error));
  }

  for (let tries = 1; tries <= SAVE_TRIES; tries++) {
    try {
      await save({ text: message.text, status });
      break;
    } catch (error) {
      console.error(`[Ask] An answer could not be saved (try ${tries}):`, error);
      if (tries < SAVE_TRIES) await new Promise((resolve) => setTimeout(resolve, SAVE_EVERY_MS));
    }
  }
  message.status = status;
  forget(job);
  tell({ type: "end", status });
}

/**
 * Follow the answer being written in a chat: the text so far at once, then what is
 * added. Null when none is. Answers a function to stop listening.
 */
export function followAnswer(chatId: string, listener: Listener): (() => void) | null {
  const job = state.jobs.get(chatId);
  if (!job) return null;
  listener({ type: "answer", message: { ...job.message } });
  job.listeners.add(listener);
  return () => job.listeners.delete(listener);
}

/** What was written stays. Resolves when it is saved */
export async function stopAnswer(chatId: string, status: AnswerStatus = "stopped") {
  const job = state.jobs.get(chatId) ?? (await findLateJob(chatId));
  job?.abort.abort(status);
  await job?.finished;
}

/** A transaction waits for the one of a question being saved, so its job is there by then */
function findLateJob(chatId: string) {
  return prisma.$transaction(async (tx) => {
    const job = state.jobs.get(chatId);
    // Without one, its end could not be saved: it would keep its reader from asking again
    if (!job) {
      await tx.chatMessage.updateMany({ where: { chatId, status: "running" }, data: { status: "interrupted" } });
    }
    return job;
  });
}

/** When a person is deleted, their chats are gone too */
export async function stopAnswersOf(userId: string) {
  const theirs = [...state.jobs.values()].filter((job) => job.userId === userId);
  await Promise.all(theirs.map(({ chatId }) => stopAnswer(chatId)));
}

/** For the shutdown: no new ones, and end those under way */
export async function stopAnswers() {
  state.closing = true;
  await Promise.all([...state.jobs.keys()].map((chatId) => stopAnswer(chatId, "interrupted")));
}

/** At the start nothing is running yet, whatever a crash left behind */
export async function interruptLeftovers() {
  await prisma.chatMessage.updateMany({ where: { status: "running" }, data: { status: "interrupted" } });
}
