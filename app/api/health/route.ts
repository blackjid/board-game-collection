import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Liveness: the process answers, without touching the database. It can still be
// late: SQLite is synchronous here, so a lock stalls the event loop for up to 5 s
// (BUSY_TIMEOUT_MS). Give probes a longer timeout than that.
export function GET() {
  return NextResponse.json({ status: "ok" });
}
