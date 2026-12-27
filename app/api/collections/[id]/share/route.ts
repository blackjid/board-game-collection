import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import prisma from "@/lib/prisma";
import { denyUnlessAdmin, denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute } from "@/lib/api-route";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/collections/[id]/share
 * Generate or regenerate a share token for a collection
 */
export const POST = apiRoute(
  "Failed to generate share token",
  async (request: NextRequest, { params }: RouteParams) => {
    const { id } = await params;

    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    // Check collection exists
    const existing = await prisma.collection.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    // The main collection's own name and sharing are settings
    const adminOnly = existing.isPrimary ? await denyUnlessAdmin() : null;
    if (adminOnly) return adminOnly;

    // Generate a random 16-character token
    const shareToken = randomBytes(12).toString("base64url");

    // Update collection with new share token
    const collection = await prisma.collection.update({
      where: { id },
      data: { shareToken },
    });

    return NextResponse.json({
      shareToken: collection.shareToken,
    });
  },
  "Collection not found"
);

/**
 * DELETE /api/collections/[id]/share
 * Remove the share token from a collection (disable sharing)
 */
export const DELETE = apiRoute(
  "Failed to remove share token",
  async (request: NextRequest, { params }: RouteParams) => {
    const { id } = await params;

    const denied = await denyUnlessCollectionManager();
    if (denied) return denied;

    // Check collection exists
    const existing = await prisma.collection.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    // The main collection's own name and sharing are settings
    const adminOnly = existing.isPrimary ? await denyUnlessAdmin() : null;
    if (adminOnly) return adminOnly;

    // Remove share token
    await prisma.collection.update({
      where: { id },
      data: { shareToken: null },
    });

    return NextResponse.json({ success: true });
  },
  "Collection not found"
);
