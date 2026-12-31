import prisma from "@/lib/prisma";
import { getDisplayImage } from "@/lib/game-data";

/** What a device keeps to have everything offline */
export interface OfflinePages {
  games: number;
  /** Addresses of pages and data that public/sw.js may save */
  pages: string[];
  /** Covers, resized */
  images: string[];
}

const PAGES = [
  "/", "/plays", "/stats", "/stats/review", "/pick",
  "/api/pick", "/api/search", "/api/plays/defaults", "/api/players", "/api/locations",
];

// Any other size is answered with these when offline. The widths are Next's own
const cover = (src: string, width: 256 | 640) =>
  `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;

/** Everything a signed-in user can open: each game, list and player, with the covers */
export async function getOfflinePages(): Promise<OfflinePages> {
  const [games, lists, players] = await Promise.all([
    prisma.game.findMany({
      // In a list now, owned before, or played without being ours
      where: { OR: [{ collections: { some: {} } }, { plays: { some: {} } }, { usedInPlays: { some: {} } }] },
      select: { id: true, image: true, thumbnail: true, selectedThumbnail: true },
    }),
    prisma.collection.findMany({
      where: { isPrimary: false, slug: { not: null } },
      select: { slug: true, isWishlist: true },
    }),
    prisma.player.findMany({ select: { id: true } }),
  ]);

  const images = games.flatMap((game) => {
    const main = getDisplayImage(game);
    // The plays page shows the small picture, which has an address of its own
    const small = game.thumbnail !== main ? game.thumbnail : null;
    return [main && cover(main, 640), small && cover(small, 256)].filter((url) => url !== null);
  });

  return {
    games: games.length,
    pages: [
      ...PAGES,
      ...lists.flatMap(({ slug, isWishlist }) => [
        `/lists/${slug}`,
        ...(isWishlist ? [] : [`/pick/lists/${slug}`, `/api/lists/${slug}/pick`]),
      ]),
      ...games.flatMap(({ id }) => [`/game/${id}`, `/api/games/${id}`]),
      ...players.map(({ id }) => `/players/${id}`),
    ],
    images: [...new Set(images)],
  };
}
