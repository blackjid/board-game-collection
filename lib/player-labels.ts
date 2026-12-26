import prisma from "./prisma";
import { playerNameKey } from "./player-name";

/**
 * The name to show for every tracked player, by id. Two people can share a
 * display name: they then show their full name, and a number if that does not
 * tell them apart either (oldest first).
 */
export async function getPlayerLabels(): Promise<Map<string, string>> {
  const players = await prisma.player.findMany({
    select: { id: true, displayName: true, firstName: true, lastName: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const count = (names: string[]) => {
    const counts = new Map<string, number>();
    for (const name of names) {
      const key = playerNameKey(name);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };

  const shared = count(players.map((p) => p.displayName));
  const full = players.map((p) =>
    shared.get(playerNameKey(p.displayName))! > 1
      ? [p.firstName, p.lastName].filter(Boolean).join(" ") || p.displayName
      : p.displayName
  );
  const stillShared = count(full);
  const seen = new Map<string, number>();

  return new Map(
    players.map((player, i) => {
      const key = playerNameKey(full[i]);
      if (stillShared.get(key)! < 2) return [player.id, full[i]];
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return [player.id, `${full[i]} (${n})`];
    })
  );
}
