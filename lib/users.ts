import type { Prisma, User } from "@prisma/client";
import prisma from "./prisma";
import { AuthError } from "./http-error";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function findUserByEmail(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
}

/** Session filter matching every session but `sessionId` (all of them without one) */
export function exceptSession(sessionId: string | null): Prisma.SessionWhereInput {
  return sessionId ? { id: { not: sessionId } } : {};
}

/**
 * Call after a demotion or delete, in the same transaction: throws (rolling it
 * back) if the caller stopped being an admin meanwhile or no admin would be left.
 */
export async function assertAdminRemains(tx: Prisma.TransactionClient, callerId: string) {
  const caller = await tx.user.findUnique({ where: { id: callerId }, select: { role: true } });
  if (caller?.role !== "admin" || (await tx.user.count({ where: { role: "admin" } })) === 0) {
    throw new AuthError("Forbidden");
  }
}
