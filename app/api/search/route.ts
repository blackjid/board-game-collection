import { NextResponse } from "next/server";
import { apiRoute } from "@/lib/api-route";
import { getCurrentUser } from "@/lib/auth";
import { getSearchGames } from "@/lib/search";
import { getVisibility } from "@/lib/visibility";

/** GET /api/search: the collection's games, for the search on every page of a phone */
export const GET = apiRoute("Failed to load the games", async () => {
  const user = await getCurrentUser();
  const games = await getSearchGames(await getVisibility(user), !!user);
  return NextResponse.json({ games });
});
