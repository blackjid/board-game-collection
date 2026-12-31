import prisma from "./prisma";
import { labelPlayers } from "./player-name";

/** The name to show for every tracked player, by id, oldest first: see labelPlayers */
export async function getPlayerLabels(): Promise<Map<string, string>> {
  return labelPlayers(
    await prisma.player.findMany({
      select: { id: true, displayName: true, firstName: true, lastName: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })
  );
}
