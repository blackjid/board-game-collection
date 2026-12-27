import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getOrCreatePrimaryCollection, getPrimaryCollection } from "@/lib/collections";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, isOptionalText, readJson } from "@/lib/api-route";

const DEFAULT_NAME = "My Collection";

export const GET = apiRoute("Failed to load settings", async () => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const primary = await getPrimaryCollection();
  return NextResponse.json({ collectionName: primary?.name ?? null });
});

export const PATCH = apiRoute("Failed to save settings", async (request: NextRequest) => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const body = await readJson(request);
  check(isOptionalText(body.collectionName, 100), "Collection name must be at most 100 characters");
  // Empty goes back to the default; not sent changes nothing
  const name =
    body.collectionName === undefined ? undefined : body.collectionName?.trim() || DEFAULT_NAME;

  const { collection, created } = await getOrCreatePrimaryCollection({
    name: name ?? DEFAULT_NAME,
    type: "manual",
  });
  const saved =
    created || name === undefined
      ? collection
      : await prisma.collection.update({ where: { id: collection.id }, data: { name } });
  return NextResponse.json({ collectionName: saved.name });
});
