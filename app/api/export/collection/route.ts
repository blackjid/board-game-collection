import { collectionCsv, getExportGames } from "@/lib/export";
import { exportRoute } from "@/lib/export-response";

/** GET /api/export/collection?format=csv|json: every game in any list */
export const GET = exportRoute("collection", "games", getExportGames, collectionCsv);
