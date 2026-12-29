import type { Loan } from "@prisma/client";
import { HttpError, prismaCode } from "@/lib/http-error";
import { homeGamesWhere } from "@/lib/games";
import { dayKey } from "@/lib/play-day";
import { getPlayerLabels } from "@/lib/player-labels";
import prisma from "@/lib/prisma";

/** For signed-in viewers only: it names people. Days are "YYYY-MM-DD" */
export interface LoanData {
  /** Null when that player was deleted: `to` is then their last name */
  playerId: string | null;
  to: string;
  lentAt: string;
  returnedAt: string | null;
  note: string | null;
}

const OPEN = { returnedAt: null };

const loanData = (loan: Loan, labels: Map<string, string>): LoanData => ({
  playerId: loan.playerId,
  to: (loan.playerId && labels.get(loan.playerId)) || loan.name,
  lentAt: dayKey(loan.lentAt),
  returnedAt: loan.returnedAt && dayKey(loan.returnedAt),
  note: loan.note,
});

/** The games that are away now, by id. Hand it no further than to signed-in viewers */
export async function getOpenLoans(): Promise<Map<string, LoanData>> {
  const loans = await prisma.loan.findMany({ where: OPEN });
  if (!loans.length) return new Map();
  const labels = await getPlayerLabels();
  return new Map(loans.map((loan) => [loan.gameId, loanData(loan, labels)]));
}

/** Leave out what is away: nobody can play it tonight */
export async function withoutLent<G extends { id: string }>(games: G[]): Promise<G[]> {
  const loans = await prisma.loan.findMany({ where: OPEN, select: { gameId: true } });
  const away = new Set(loans.map((loan) => loan.gameId));
  return games.filter((game) => !away.has(game.id));
}

/** A game's loans, the open one first, then the latest */
export async function getLoansOfGame(gameId: string): Promise<LoanData[]> {
  const loans = await prisma.loan.findMany({
    where: { gameId },
    orderBy: [{ returnedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
  });
  if (!loans.length) return [];
  const labels = await getPlayerLabels();
  return loans.map((loan) => loanData(loan, labels));
}

interface LoanInput {
  playerId: string;
  lentAt: Date;
  note: string | null;
}

async function withName({ playerId, ...input }: LoanInput) {
  const player = await prisma.player.findUnique({ where: { id: playerId } });
  if (!player) throw new HttpError("That person no longer exists. Choose another.", 400);
  return { ...input, playerId, name: player.displayName };
}

const alreadyLent = (error: unknown) =>
  prismaCode(error) === "P2002" ? new HttpError("This game is already lent out", 409) : error;

export async function lendGame(gameId: string, input: LoanInput) {
  const where = await homeGamesWhere();
  const owned = where && (await prisma.collectionGame.findFirst({ where: { ...where, gameId } }));
  if (!owned) throw new HttpError("Only a game in your collection can be lent", 409);
  // One open loan per game: the database refuses a second one
  await prisma.loan.create({ data: { gameId, ...(await withName(input)) } }).catch((error) => {
    throw alreadyLent(error);
  });
}

async function openLoan(gameId: string) {
  const loan = await prisma.loan.findFirst({ where: { gameId, ...OPEN } });
  if (!loan) throw new HttpError("This game is not lent out", 409);
  return loan;
}

export async function editLoan(gameId: string, input: LoanInput) {
  const { id } = await openLoan(gameId);
  await prisma.loan.update({ where: { id }, data: await withName(input) });
}

export async function returnGame(gameId: string, day: Date) {
  const { id, lentAt } = await openLoan(gameId);
  // Never back before it left
  await prisma.loan.update({ where: { id }, data: { returnedAt: day < lentAt ? lentAt : day } });
}

/** Take back the last "returned" */
export async function undoReturn(gameId: string) {
  const loan = await prisma.loan.findFirst({
    where: { gameId, returnedAt: { not: null } },
    orderBy: [{ returnedAt: "desc" }, { createdAt: "desc" }],
  });
  if (!loan) throw new HttpError("This game was not lent out", 409);
  await prisma.loan.update({ where: { id: loan.id }, data: OPEN }).catch((error) => {
    throw alreadyLent(error);
  });
}
