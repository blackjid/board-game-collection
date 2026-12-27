import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { denyUnlessCollectionManager } from "@/lib/api-auth";
import { apiRoute, check, readJson } from "@/lib/api-route";
import { isAllowedImageUrl } from "@/lib/image-url";
import { parseJsonArray } from "@/lib/json-array";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const denied = await denyUnlessCollectionManager();
  if (denied) return denied;

  const { id } = await params;

  const game = await prisma.game.findUnique({
    where: { id },
    select: {
      id: true,
      selectedThumbnail: true,
      componentImages: true,
      availableImages: true,
      image: true,
    },
  });

  if (!game) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  return NextResponse.json({
    gameId: game.id,
    selectedThumbnail: game.selectedThumbnail,
    componentImages: parseJsonArray(game.componentImages),
    availableImages: parseJsonArray(game.availableImages),
    defaultImage: game.image,
  });
}

export const PATCH = apiRoute("Failed to update preferences", updateGame, "Game not found");

async function updateGame(request: NextRequest, { params }: RouteParams) {
  const denied = await denyUnlessCollectionManager();
  if (denied) return denied;

  const { id } = await params;
  const body = await readJson(request);
  const { selectedThumbnail, componentImages } = body;
  check(
    selectedThumbnail === undefined || selectedThumbnail === null ||
      isAllowedImageUrl(selectedThumbnail),
    "selectedThumbnail must be a BoardGameGeek image URL"
  );
  check(
    componentImages === undefined ||
      (Array.isArray(componentImages) && componentImages.length <= 100 &&
        componentImages.every(isAllowedImageUrl)),
    "componentImages must be BoardGameGeek image URLs"
  );

  const game = await prisma.game.findUnique({ where: { id } });
  if (!game) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  const updateData: Record<string, unknown> = {};

  // Update selected thumbnail
  if (body.selectedThumbnail !== undefined) {
    updateData.selectedThumbnail = body.selectedThumbnail;
  }

  // Update component images (array of URLs)
  if (body.componentImages !== undefined) {
    updateData.componentImages = JSON.stringify(body.componentImages);
  }

  const updatedGame = await prisma.game.update({
    where: { id },
    data: updateData,
  });

  return NextResponse.json({
    success: true,
    gameId: updatedGame.id,
    selectedThumbnail: updatedGame.selectedThumbnail,
    componentImages: parseJsonArray(updatedGame.componentImages),
  });
}
