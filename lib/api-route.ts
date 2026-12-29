import { NextResponse } from "next/server";
import { HttpError, isRecordNotFound, prismaCode } from "./http-error";

export const MAX_BODY_BYTES = 256 * 1024;

export function errorResponse(error: unknown, fallback: string, notFound = "Not found") {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (isRecordNotFound(error)) {
    return NextResponse.json({ error: notFound }, { status: 404 });
  }
  // Foreign key and unique constraints
  if (prismaCode(error) === "P2003") {
    return NextResponse.json({ error: "A referenced record does not exist" }, { status: 400 });
  }
  if (prismaCode(error) === "P2002") {
    return NextResponse.json({ error: "That already exists" }, { status: 409 });
  }
  console.error(`${fallback}:`, error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/**
 * Wrap a route handler: HttpError (incl. auth and bad input) answers with its
 * status, a missing record with 404, a broken constraint with 400/409, anything
 * else is logged and answers 500.
 */
export function apiRoute<Args extends unknown[]>(
  fallback: string,
  handler: (...args: Args) => Promise<NextResponse>,
  notFound?: string
) {
  return async (...args: Args): Promise<NextResponse> => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorResponse(error, fallback, notFound);
    }
  };
}

/** Read at most `maxBytes`, without buffering the rest of an oversized body */
async function readText(request: Request, maxBytes: number): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new HttpError("Request body is too large", 413);
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * The request body as a JSON object; 400 if it is anything else. With
 * `optional`, a missing body reads as {}.
 */
export async function readJson<T = Record<string, unknown>>(
  request: Request,
  { maxBytes = MAX_BODY_BYTES, optional = false } = {}
): Promise<T> {
  const text = await readText(request, maxBytes);
  if (optional && !text) return {} as T;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError("Invalid JSON", 400);
  }
  check(isObject(body), "Request body must be a JSON object");
  return body as T;
}

// ============================================================================
// Validation
// ============================================================================

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(message, 400);
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}

/** Absent, null or a string no longer than `max` */
export function isOptionalText(value: unknown, max: number): value is string | null | undefined {
  return value === undefined || value === null || isText(value, max);
}

/** A calendar day, stored as its UTC midnight so no time zone can move it */
export function parseDay(value: unknown): Date | null {
  if (value === null || value === "") return null;
  check(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value), "Invalid date");
  const date = new Date(`${value}T00:00:00Z`);
  // Rejects days such as 30 February, which Date rolls over
  check(!isNaN(date.getTime()) && date.toISOString().startsWith(value), "Invalid date");
  return date;
}

/** A separate message for text that is only too long; other checks follow */
export function checkLength(value: unknown, label: string, max: number) {
  check(typeof value !== "string" || value.length <= max, `${label} must be at most ${max} characters`);
}

/** A whole number from the query string, capped at `max`; `fallback` if absent */
export function intParam<F>(
  params: URLSearchParams,
  name: string,
  { min = 0, max, fallback }: { min?: number; max: number; fallback: F }
): number | F {
  const value = params.get(name);
  if (!value) return fallback;
  check(/^\d+$/.test(value) && Number(value) >= min, `${name} must be a whole number of at least ${min}`);
  return Math.min(Number(value), max);
}
