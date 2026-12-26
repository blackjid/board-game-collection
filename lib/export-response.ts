import { NextRequest, NextResponse } from "next/server";
import { denyUnlessUser } from "./api-auth";
import { apiRoute, check } from "./api-route";
import type { CsvSeparator } from "./csv";
import { EXPORT_VERSION } from "./export";
import { isCrossSite } from "./same-origin";

/** Headers of a file that must not stay in any cache */
export function downloadHeaders(name: string, extension: string, type: string) {
  const date = new Date().toISOString().slice(0, 10);
  return {
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="board-games-${name}-${date}.${extension}"`,
    "Cache-Control": "no-store",
  };
}

/** GET ?format=csv|json[&separator=semicolon] for signed-in users */
export function exportRoute<T>(
  name: "plays" | "collection",
  key: "plays" | "games",
  read: () => Promise<T[]>,
  csv: (rows: T[], separator: CsvSeparator) => string
) {
  return apiRoute(`Failed to export the ${name}`, async (request: NextRequest) => {
    const denied = await denyUnlessUser();
    if (denied) return denied;
    if (isCrossSite(request)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const format = request.nextUrl.searchParams.get("format") ?? "csv";
    check(format === "csv" || format === "json", "format must be csv or json");

    const separator = request.nextUrl.searchParams.get("separator") ?? "comma";
    check(separator === "comma" || separator === "semicolon", "separator must be comma or semicolon");

    const rows = await read();
    const body =
      format === "csv"
        ? csv(rows, separator === "semicolon" ? ";" : ",")
        : JSON.stringify(
            { version: EXPORT_VERSION, type: name, exportedAt: new Date().toISOString(), [key]: rows },
            null,
            2
          );
    const type = format === "csv" ? "text/csv; charset=utf-8" : "application/json";
    return new NextResponse(body, { headers: downloadHeaders(name, format, type) });
  });
}
