import { TtlCache } from "./ttl-cache";

export interface BggSearchHit {
  id: string;
  name: string;
  yearPublished: number | null;
  thumbnail: string | null;
  isExpansion: boolean;
}

/** What BGG answered, so repeating a search does not spend its quota again */
export const bggSearchCache = new TtlCache<BggSearchHit[]>(5 * 60 * 1000, 100);
