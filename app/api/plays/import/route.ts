import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, isObject, isText, readJson } from "@/lib/api-route";
import { getCurrentUser } from "@/lib/auth";
import { importBggPlays } from "@/lib/bgg-plays";
import { bggErrorResponse } from "@/lib/bgg-response";

const MAX_ENTRIES = 20_000;

/**
 * POST /api/plays/import { username, ids, people }
 * Saves the chosen entries of a BoardGameGeek play log, read again from there.
 * `people` maps names to player ids; the other names are guests
 */
export const POST = apiRoute("Failed to import plays", async (request: NextRequest) => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  const user = await getCurrentUser();

  const { username, ids, people } = await readJson(request);
  check(isText(username, 100) && username.trim(), "BGG username is required");
  check(
    Array.isArray(ids) && ids.length > 0 && ids.length <= MAX_ENTRIES && ids.every((id) => isText(id, 32)),
    "Choose the plays to import"
  );
  check(isObject(people) && Object.values(people).every((id) => isText(id, 64)), "Invalid people");
  try {
    return NextResponse.json(
      await importBggPlays(user!.id, {
        username: username.trim(),
        ids: ids as string[],
        people: people as Record<string, string>,
      })
    );
  } catch (error) {
    return bggErrorResponse(error, "import the plays");
  }
});
