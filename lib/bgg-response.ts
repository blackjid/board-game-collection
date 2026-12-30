import { NextResponse } from "next/server";
import { BggError, bggErrorStatus } from "@/lib/bgg/errors";

/** Answers a failed BGG request with its code, which explainBggError reads. Other errors go on */
export function bggErrorResponse(error: unknown, doing: string) {
  if (!(error instanceof BggError)) throw error;
  console.error(`[Import] Could not ${doing}:`, error);
  return NextResponse.json(
    { error: error.message, code: error.code },
    { status: bggErrorStatus(error.code) }
  );
}
