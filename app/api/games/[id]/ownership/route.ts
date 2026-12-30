import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute, check, isOptionalText, parseDay, readJson } from "@/lib/api-route";
import { getLoansOfGame } from "@/lib/loans";
import { fulfilWishes } from "@/lib/wishlist";
import { findPrimaryLink, getOwnership } from "@/lib/ownership";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/games/[id]/ownership
 * The record in the primary collection and the open loan, for the forms that edit them
 */
export const GET = apiRoute("Failed to load game", async (_request: NextRequest, { params }: RouteParams) => {
  const denied = await denyUnlessCollectionManager();
  if (denied) return denied;

  const { id } = await params;
  const [ownership, loans] = await Promise.all([getOwnership(id), getLoansOfGame(id)]);
  return NextResponse.json({ ownership, loan: loans.find((loan) => !loan.returnedAt) ?? null });
});

/**
 * PATCH /api/games/[id]/ownership
 * Acquisition date, notes, and owned or previously owned, in the primary
 * collection
 */
export const PATCH = apiRoute(
  "Failed to update game",
  async (request: NextRequest, { params }: RouteParams) => {
    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    const { id } = await params;
    const { acquisitionDate, notes, owned } = await readJson(request);
    check(isOptionalText(notes, 2000), "Notes must be at most 2000 characters");
    check(owned === undefined || typeof owned === "boolean", "Invalid owned");

    const link = await findPrimaryLink(id);
    if (!link) {
      return NextResponse.json({ error: "Game is not in your collection" }, { status: 404 });
    }

    await prisma.collectionGame.update({
      where: { id: link.id },
      data: {
        ...(acquisitionDate !== undefined && { acquisitionDate: parseDay(acquisitionDate) }),
        ...(notes !== undefined && { notes: notes?.trim() || null }),
        // Only a change: saving what already holds keeps its day
        ...(owned !== undefined &&
          owned === !!link.removedAt && {
            removedAt: owned ? null : new Date(),
          }),
      },
    });

    if (owned) await fulfilWishes(prisma, [id]);

    return NextResponse.json({ ownership: await getOwnership(id) });
  }
);
