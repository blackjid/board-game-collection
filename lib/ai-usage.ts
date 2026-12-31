/**
 * What requests to the AI provider cost, and the limits on it.
 *
 * Reserve the most a request can cost before sending it, settle with what it did
 * cost after. One that never settles (a crash) keeps counting at its most: the
 * provider may have billed it.
 */
import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { AI_MODELS, type AiModel, type AskSettings } from "./ai-models";
import { HttpError } from "./http-error";

export interface Tokens {
  /** All of them, cached ones too */
  input: number;
  cached?: number;
  /** Those the provider put in its cache: a quarter dearer */
  written?: number;
  output: number;
}

/** In millionths of a dollar, rounded up */
export function costOf(model: AiModel, { input, cached = 0, written = 0, output }: Tokens): number {
  const { price } = AI_MODELS[model];
  return Math.ceil((input - cached + written / 4) * price.input + cached * price.cached + output * price.output);
}

/** Months and days are UTC, as everywhere in the app */
const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()));
const dayStart = (now: Date) => new Date(now.toISOString().slice(0, 10));

async function monthlyMicroUsd(db: Prisma.TransactionClient, now: Date): Promise<number> {
  const { _sum } = await db.aiUsage.aggregate({
    _sum: { microUsd: true },
    where: { createdAt: { gte: monthStart(now) } },
  });
  return _sum.microUsd ?? 0;
}

/** US dollars used this month, with what running requests may still cost */
export async function monthlyCost(now = new Date()): Promise<number> {
  return (await monthlyMicroUsd(prisma, now)) / 1_000_000;
}

interface Reservation {
  userId: string;
  /** Leave out for work that is no question, such as looking for a rulebook */
  questionId?: string;
  /** The most the request can use */
  tokens: Tokens;
  settings: Pick<AskSettings, "model" | "monthlyLimit" | "dailyQuestions">;
}

/**
 * Throws a 429, for the reader, when a limit would be passed. Answers the id to
 * settle. Within `tx`, refusing undoes the rest of it too.
 */
export function reserveUsage(reservation: Reservation, tx?: Prisma.TransactionClient): Promise<string> {
  return tx ? reserve(tx, reservation) : prisma.$transaction((own) => reserve(own, reservation));
}

async function reserve(tx: Prisma.TransactionClient, { userId, questionId, tokens, settings }: Reservation) {
  const { model, monthlyLimit, dailyQuestions } = settings;
  const now = new Date();
  const most = costOf(model, tokens);
  if (most > monthlyLimit * 1_000_000) {
    throw new HttpError("This could cost more than a whole month's limit. An admin can raise it in Settings, or choose a cheaper model.", 429);
  }
  // Written first: that takes SQLite's write lock, so two requests cannot both
  // see room for one. Refusing rolls it back.
  const { id } = await tx.aiUsage.create({
    data: { userId, questionId, model, microUsd: most, createdAt: now },
  });
  if ((await monthlyMicroUsd(tx, now)) > monthlyLimit * 1_000_000) {
    throw new HttpError("This month's limit is reached. An admin can raise it in Settings.", 429);
  }
  if (questionId) {
    const questions = await tx.aiUsage.groupBy({
      by: ["questionId"],
      where: { userId, questionId: { not: null }, createdAt: { gte: dayStart(now) } },
    });
    if (questions.length > dailyQuestions) {
      throw new HttpError(
        `You have asked ${dailyQuestions} questions today, which is the limit. You can ask again tomorrow.`,
        429
      );
    }
  }
  return id;
}

/** Nothing was billed */
export async function releaseUsage(id: string) {
  await prisma.aiUsage.deleteMany({ where: { id } });
}

/** The request is over: count what it really used */
export async function settleUsage(id: string, model: AiModel, tokens: Tokens) {
  await prisma.aiUsage.update({
    where: { id },
    data: { microUsd: costOf(model, tokens), inputTokens: tokens.input, outputTokens: tokens.output },
  });
}
