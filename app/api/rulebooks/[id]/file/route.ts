import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { apiRoute } from "@/lib/api-route";
import { requireAsker } from "@/lib/chat-route";
import { DOWNLOAD_LENGTH_HEADER } from "@/lib/content-length";
import { openRulebook } from "@/lib/rulebooks";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET /api/rulebooks/[id]/file: the PDF, shown by the browser */
export const GET = apiRoute(
  "Failed to open the rulebook",
  async (_request: NextRequest, { params }: RouteParams) => {
    await requireAsker();
    const { name, size, stream } = await openRulebook((await params).id);
    return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="rulebook.pdf"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}.pdf`,
        "Cache-Control": "private, no-store",
        [DOWNLOAD_LENGTH_HEADER]: String(size),
      },
    });
  },
  "Rulebook not found"
);
