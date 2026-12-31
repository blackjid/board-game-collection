import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, readJson } from "@/lib/api-route";
import { validAskSettings } from "@/lib/ai-models";
import { askEnabled } from "@/lib/ai-key";
import { getAskStatus, saveAskSettings } from "@/lib/ai-settings";

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export const GET = apiRoute("Failed to load settings", async () => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  if (!askEnabled()) return notFound();

  return NextResponse.json(await getAskStatus());
});

export const PATCH = apiRoute("Failed to save settings", async (request: NextRequest) => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  if (!askEnabled()) return notFound();

  const body = await readJson(request);
  const changes = validAskSettings(body);
  check(Object.keys(body).every((key) => key in changes), "Invalid setting");

  await saveAskSettings(changes);
  return NextResponse.json(await getAskStatus());
});
