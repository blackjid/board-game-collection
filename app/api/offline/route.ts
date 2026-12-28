import { NextResponse } from "next/server";
import { denyUnlessUser } from "@/lib/api-auth";
import { apiRoute } from "@/lib/api-route";
import { getOfflinePages } from "@/lib/offline-pages";

/**
 * GET /api/offline
 * The pages and covers a device keeps to have the whole collection offline
 */
export const GET = apiRoute("Failed to list what to keep offline", async () => {
  const denied = await denyUnlessUser();
  if (denied) return denied;

  return NextResponse.json(await getOfflinePages());
});
