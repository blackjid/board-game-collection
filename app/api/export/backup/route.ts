import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { errorResponse } from "@/lib/api-route";
import { createBackup } from "@/lib/backup";
import { DOWNLOAD_LENGTH_HEADER } from "@/lib/content-length";
import { downloadHeaders } from "@/lib/export-response";
import { isSameOrigin } from "@/lib/same-origin";

/**
 * The Settings form posts here so the browser saves the file as it arrives,
 * without holding it in memory. A failure then goes back to the form instead of
 * replacing the page with JSON. The Location is relative: behind a proxy the
 * server does not know its public address.
 */
function fail(request: NextRequest, response: NextResponse): NextResponse {
  if (!request.headers.get("accept")?.includes("text/html")) return response;
  const reason = response.status === 409 ? "busy" : "failed";
  return new NextResponse(null, {
    status: 303,
    headers: { Location: `/settings?section=data&backup=${reason}` },
  });
}

/**
 * POST /api/export/backup: download the database (admin only). POST and
 * same-origin, so no other site can start it.
 */
export async function POST(request: NextRequest) {
  try {
    const denied = await denyUnlessAdmin();
    if (denied) return fail(request, denied);
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { stream, size } = await createBackup(request.signal);
    return new NextResponse(stream, {
      headers: {
        ...downloadHeaders("backup", "db", "application/vnd.sqlite3"),
        [DOWNLOAD_LENGTH_HEADER]: String(size),
      },
    });
  } catch (error) {
    return fail(request, errorResponse(error, "Failed to back up the database"));
  }
}
