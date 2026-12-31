import { NextRequest, NextResponse } from "next/server";
import { apiRoute, check, checkLength, readJson } from "@/lib/api-route";
import { requireRulebookEditor } from "@/lib/chat-route";
import { saveHouseRules } from "@/lib/rulebooks";
import { MAX_HOUSE_RULES } from "@/lib/rulebook-types";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** PATCH /api/games/[id]/house-rules: { text }, empty for none */
export const PATCH = apiRoute(
  "Failed to save the house rules",
  async (request: NextRequest, { params }: RouteParams) => {
    await requireRulebookEditor();
    const { text } = await readJson(request);
    checkLength(text, "House rules", MAX_HOUSE_RULES);
    check(typeof text === "string", "Text is required");
    await saveHouseRules((await params).id, text);
    return NextResponse.json({ success: true });
  }
);
