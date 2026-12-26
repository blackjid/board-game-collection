import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { getVisibility } from "@/lib/visibility";
import {
  MAX_SESSION_GAMES,
  cleanName,
  createSessionWithHost,
  expireOldSessions,
  takeCreationSlot,
} from "@/lib/pick-sessions";
import { apiRoute, check, isText, readJson } from "@/lib/api-route";
import { getClientIp } from "@/lib/client-ip";
import { cleanFilters } from "@/lib/pick-filters";
import { DECK_SIZE, type Filters } from "@/lib/picker";
import { setSecretCookie } from "./http";

// Generate a 6-character alphanumeric code
function generateSessionCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excluded similar chars like 0/O, 1/I
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// Ensure unique code
async function getUniqueSessionCode(): Promise<string> {
  let code = generateSessionCode();
  let attempts = 0;
  while (attempts < 10) {
    const existing = await prisma.pickSession.findUnique({ where: { code } });
    if (!existing) return code;
    code = generateSessionCode();
    attempts++;
  }
  throw new Error("Failed to generate unique session code");
}

interface CreateSessionBody {
  hostName: string;
  type?: "solo" | "collaborative";  // Defaults to "collaborative"
  filters: Filters;
  gameIds: string[];
  /** How many games matched the filters before the deck was capped */
  matched?: number;
  // For solo sessions that are already complete
  winnerGameId?: string;
  // Share token of the list the games come from
  shareToken?: string;
}

/**
 * POST /api/pick/sessions
 * Create a new pick session (solo or collaborative)
 */
export const POST = apiRoute(
  "Failed to create session",
  async (request: NextRequest) => {
    const body = await readJson<CreateSessionBody>(request);
    const { type = "collaborative", filters, winnerGameId, shareToken } = body;
    const hostName = cleanName(body.hostName);

    if (!hostName || !Array.isArray(body.gameIds) || body.gameIds.length === 0) {
      return NextResponse.json(
        { error: "Missing required fields: hostName, gameIds" },
        { status: 400 }
      );
    }

    check(
      body.gameIds.length <= MAX_SESSION_GAMES,
      `A session can have at most ${MAX_SESSION_GAMES} games`
    );
    const storedFilters = cleanFilters(filters);
    check(type === "solo" || type === "collaborative", "Invalid session type");
    check(
      type === "solo" || body.gameIds.length <= DECK_SIZE,
      `A group session can have at most ${DECK_SIZE} games. Reload the page and try again.`
    );
    const { matched } = body;
    check(
      matched === undefined ||
        (Number.isInteger(matched) && matched >= body.gameIds.length && matched <= MAX_SESSION_GAMES),
      "Invalid number of matching games"
    );

    // Reading a session returns its games, so only take ones the caller can see
    const user = await getCurrentUser();
    const visibility = await getVisibility(user, shareToken);
    const gameIds = [...new Set(body.gameIds)].filter(
      (id) => isText(id, 64) && (visibility?.ownedIds.has(id) ?? true)
    );
    if (gameIds.length === 0 || (winnerGameId && !gameIds.includes(winnerGameId))) {
      return NextResponse.json(
        { error: "These games are not available to you" },
        { status: 403 }
      );
    }

    // Signed-in users are not limited, so guests can't lock them out
    if (!user) takeCreationSlot(getClientIp(request.headers));
    // Housekeeping must not stop anyone from playing
    await expireOldSessions().catch((error) => console.error("Failed to expire sessions:", error));

    const code = await getUniqueSessionCode();

    // For solo sessions with a winner already selected, mark as completed
    const isSoloComplete = type === "solo" && winnerGameId;

    const { session, playerId, secret } = await createSessionWithHost(
      {
        code,
        type,
        hostName,
        status: isSoloComplete ? "completed" : "active",
        filtersJson: JSON.stringify({ ...storedFilters, matched }),
        gameIdsJson: JSON.stringify(gameIds),
        winnerGameId: winnerGameId || null,
        completedAt: isSoloComplete ? new Date() : null,
      },
      {
        status: isSoloComplete ? "done" : "picking",
        progress: isSoloComplete ? gameIds.length : 0,
      }
    );

    const response = NextResponse.json({
      session: {
        id: session.id,
        code: session.code,
        type: session.type,
        hostName: session.hostName,
        status: session.status,
        winnerGameId: session.winnerGameId,
      },
      playerId,
      totalGames: gameIds.length,
    });
    // Solo history entries are never rejoined
    if (!isSoloComplete) setSecretCookie(request, response, session.code, secret);
    return response;
  }
);

/**
 * GET /api/pick/sessions
 * List active sessions (admin only)
 */
export const GET = apiRoute(
  "Failed to list sessions",
  async () => {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;

    const sessions = await prisma.pickSession.findMany({
      where: { status: "active" },
      include: {
        players: { omit: { secretHash: true } },
        _count: { select: { votes: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ sessions });
  }
);
