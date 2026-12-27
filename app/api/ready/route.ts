import { access, constants } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDatabaseUrl } from "@/lib/database-url";

export const dynamic = "force-dynamic";

/**
 * A database restored with the wrong owner still reads, but nobody can log in.
 * Only asks for permissions: nothing is written.
 */
async function checkWritable() {
  const url = getDatabaseUrl();
  if (!url.startsWith("file:")) return;
  const file = path.resolve(url.slice("file:".length).split("?")[0]);
  // The directory too: SQLite creates its journal there
  for (const target of [file, path.dirname(file)]) {
    await access(target, constants.W_OK).catch((error) => {
      // A path we read differently from SQLite must not take the app down
      if (error.code !== "ENOENT") throw error;
    });
  }
}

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
    await checkWritable();
  } catch (error) {
    console.error("Readiness check failed:", error);
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  }
  return NextResponse.json({ status: "ok" });
}
