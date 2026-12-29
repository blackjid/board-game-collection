import { NextRequest, NextResponse } from "next/server";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute, check, isOptionalText, isText, parseDay, readJson } from "@/lib/api-route";
import { editLoan, lendGame, returnGame, undoReturn } from "@/lib/loans";

interface RouteParams {
  params: Promise<{ id: string }>;
}

function parseLoan({ playerId, lentAt, note }: Record<string, unknown>) {
  check(isText(playerId, 64) && playerId, "Choose who has it");
  const day = parseDay(lentAt);
  check(day, "Choose the day it was lent");
  check(isOptionalText(note, 500), "The note must be at most 500 characters");
  return { playerId, lentAt: day, note: note?.trim() || null };
}

/** POST /api/games/[id]/loan { playerId, lentAt, note }: lend a game of the collection */
export const POST = apiRoute("Failed to lend game", async (request: NextRequest, { params }: RouteParams) => {
  const denied = await denyUnlessCollectionManager();
  if (denied) return denied;

  const { id } = await params;
  await lendGame(id, parseLoan(await readJson(request)));
  return NextResponse.json({ success: true });
});

/**
 * PATCH /api/games/[id]/loan
 * { returnedAt: day } ends the open loan, { returnedAt: null } takes that back;
 * { playerId, lentAt, note } corrects the open one
 */
export const PATCH = apiRoute("Failed to save the loan", async (request: NextRequest, { params }: RouteParams) => {
  const denied = await denyUnlessCollectionManager();
  if (denied) return denied;

  const { id } = await params;
  const body = await readJson(request);
  if (body.returnedAt === undefined) await editLoan(id, parseLoan(body));
  else {
    const day = parseDay(body.returnedAt);
    await (day ? returnGame(id, day) : undoReturn(id));
  }
  return NextResponse.json({ success: true });
});
