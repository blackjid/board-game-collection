/** One of five colours (app/globals.css): under 5, 6, 7, 8, and 8 or more */
export function ratingTextClass(rating: number): string {
  // By the figure shown, so "7.0" never takes the colour of the sixes
  const shown = Number(rating.toFixed(1));
  if (shown < 5) return "text-rating-1";
  if (shown < 6) return "text-rating-2";
  if (shown < 7) return "text-rating-3";
  if (shown < 8) return "text-rating-4";
  return "text-rating-5";
}
