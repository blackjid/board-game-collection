import { NextRequest, NextResponse } from "next/server";
import { apiRoute, check, isText, readJson } from "@/lib/api-route";
import { requireRulebookEditor } from "@/lib/chat-route";
import { HttpError } from "@/lib/http-error";
import { isCrossSite } from "@/lib/same-origin";
import { addRulebook } from "@/lib/rulebooks";
import { MAX_PDF_MB } from "@/lib/rulebook-types";

/**
 * POST /api/rulebooks: read a PDF and keep it for a game. Either the file itself
 * as the body, with ?game= and ?name=, or { gameId, url } to download it here.
 */
export const POST = apiRoute(
  "Failed to add the rulebook",
  async (request: NextRequest) => {
    await requireRulebookEditor();
    if (isCrossSite(request)) throw new HttpError("Forbidden", 403);

    if (request.headers.get("content-type") === "application/pdf") {
      const gameId = request.nextUrl.searchParams.get("game");
      const name = request.nextUrl.searchParams.get("name") ?? "";
      check(gameId && request.body, "A game and a PDF are required");
      if (Number(request.headers.get("content-length")) > MAX_PDF_MB * 1024 * 1024) {
        throw new HttpError(`This PDF is larger than ${MAX_PDF_MB} MB.`, 413);
      }
      const rulebook = await addRulebook(gameId, { file: request.body, name }, request.signal);
      return NextResponse.json({ rulebook }, { status: 201 });
    }

    const { gameId, url } = await readJson(request);
    check(isText(gameId, 50) && gameId, "A game is required");
    check(isText(url, 2000) && url.trim(), "A link is required");
    const rulebook = await addRulebook(gameId, { url }, request.signal);
    return NextResponse.json({ rulebook }, { status: 201 });
  },
  "Game not found"
);
