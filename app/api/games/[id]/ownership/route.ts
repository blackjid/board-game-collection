import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute, check, isOptionalText, readJson } from "@/lib/api-route";
import { findPrimaryLink, getOwnership, isSyncDecided } from "@/lib/ownership";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** A calendar day, stored as its UTC midnight so no time zone can move it */
function parseDay(value: unknown): Date | null {
  if (value === null || value === "") return null;
  check(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value), "Invalid date");
  const date = new Date(`${value}T00:00:00Z`);
  // Rejects days such as 30 February, which Date rolls over
  check(!isNaN(date.getTime()) && date.toISOString().startsWith(value), "Invalid date");
  return date;
}

/**
 * PATCH /api/games/[id]/ownership
 * Acquisition date, notes, and owned or previously owned, in the primary
 * collection. Owned or not, once changed by hand it is "manual", out of the
 * BoardGameGeek sync's reach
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
        // Only a change: saving what already holds keeps its day and its source
        ...(owned !== undefined &&
          owned === !!link.removedAt && {
            removedAt: owned ? null : new Date(),
            addedBy: "manual",
          }),
      },
    });

    return NextResponse.json({ ownership: await getOwnership(id) });
  }
);

/**
 * DELETE /api/games/[id]/ownership
 * The game was added by mistake: forget it was ever in the primary collection,
 * date and notes included. The game itself, its plays and lists stay
 */
export const DELETE = apiRoute(
  "Failed to remove game",
  async (_request: NextRequest, { params }: RouteParams) => {
    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    const { id } = await params;
    const link = await findPrimaryLink(id);
    if (!link) {
      return NextResponse.json({ error: "Game is not in your collection" }, { status: 404 });
    }
    if (isSyncDecided(link)) {
      return NextResponse.json(
        {
          error:
            'This game came from BoardGameGeek, so the next sync would add it back. Choose "No longer own it" instead.',
        },
        { status: 409 }
      );
    }

    await prisma.collectionGame.delete({ where: { id: link.id } });
    return NextResponse.json({ success: true });
  }
);
