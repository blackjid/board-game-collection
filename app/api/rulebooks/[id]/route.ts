import { NextRequest, NextResponse } from "next/server";
import { apiRoute } from "@/lib/api-route";
import { requireRulebookEditor } from "@/lib/chat-route";
import { deleteRulebook } from "@/lib/rulebooks";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** DELETE /api/rulebooks/[id]: its text and its PDF */
export const DELETE = apiRoute(
  "Failed to delete the rulebook",
  async (_request: NextRequest, { params }: RouteParams) => {
    await requireRulebookEditor();
    await deleteRulebook((await params).id);
    return NextResponse.json({ success: true });
  },
  "Rulebook not found"
);
