import { getExportPlays, playsCsv } from "@/lib/export";
import { exportRoute } from "@/lib/export-response";

/** GET /api/export/plays?format=csv|json: every logged play */
export const GET = exportRoute("plays", "plays", getExportPlays, playsCsv);
