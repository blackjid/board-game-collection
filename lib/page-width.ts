/**
 * A page's side padding and, on wide windows, its centred width. The header
 * (components/PageHeader) and the content take the same, so their edges line up.
 * "capped": plays, statistics, a game. "narrow": settings, profile.
 */
export type PageWidth = "capped" | "narrow";

const MAX_WIDTH: Record<PageWidth, string> = {
  capped: "max-w-[75.5rem]", // 1208px
  narrow: "max-w-[48.5rem]", // 776px
};

export function pageWidth(width?: PageWidth): string {
  return `mx-auto w-full px-4 md:px-7 ${width ? MAX_WIDTH[width] : ""}`.trimEnd();
}
