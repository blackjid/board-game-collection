/** Rulebooks, for the server and the browser */

export const MAX_PDF_MB = 30;
export const MAX_HOUSE_RULES = 4000;

export interface RulebookData {
  id: string;
  name: string;
  language: string | null;
  pageCount: number;
  /** Where it was downloaded from: the website only */
  source: string | null;
}

export interface GameRulebooks {
  game: { id: string; name: string; image: string | null };
  rulebooks: RulebookData[];
  houseRules: string | null;
}

/** A game on the Rulebooks page */
export interface RulebookGame {
  id: string;
  name: string;
  image: string | null;
  rulebooks: Pick<RulebookData, "language" | "pageCount">[];
  hasHouseRules: boolean;
}

const languages = new Intl.DisplayNames(["en"], { type: "language" });

/** "English, 24 pages" */
export const rulebookText = ({ language, pageCount }: Pick<RulebookData, "language" | "pageCount">) =>
  [language && languages.of(language), `${pageCount} ${pageCount === 1 ? "page" : "pages"}`].filter(Boolean).join(", ");

export const rulebookFile = (id: string) => `/api/rulebooks/${id}/file`;
