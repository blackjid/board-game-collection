import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

// Public and unlimited, so requests that arrive together share one query
let check: Promise<unknown> | null = null;

function checkDatabase() {
  // Reads a real table: SELECT 1 would pass without a usable database file
  return (check ??= (async () => prisma.user.findFirst({ select: { id: true } }))().finally(
    () => (check = null)
  ));
}

// Readiness: can serve requests. The reason for a failure is only logged.
export async function GET() {
  try {
    await checkDatabase();
  } catch (error) {
    console.error("Readiness check failed:", error);
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  }
  return NextResponse.json({ status: "ok" });
}
