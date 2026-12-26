import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Normalize a string for accent-insensitive search.
 * Removes diacritics (accents) and converts to lowercase.
 * e.g., "María" -> "maria", "José" -> "jose"
 */
export function normalizeForSearch(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * onSubmit for a dialog's form. It stops there: React bubbles submit out of a
 * portal into any form around the dialog
 */
export function onFormSubmit(save: () => unknown) {
  return (event: { preventDefault(): void; stopPropagation(): void }) => {
    event.preventDefault();
    event.stopPropagation();
    void save();
  };
}

/** Red (4 and below) through yellow (6) to green (8 and above) */
export function getRatingColor(rating: number): string {
  const normalized = (Math.max(4, Math.min(8, rating)) - 4) / 4;
  if (normalized < 0.5) {
    const t = normalized * 2;
    return `rgb(220, ${Math.round(80 + t * 140)}, ${Math.round(60 - t * 20)})`;
  }
  const t = (normalized - 0.5) * 2;
  return `rgb(${Math.round(220 - t * 140)}, ${Math.round(180 + t * 20)}, ${Math.round(40 + t * 40)})`;
}
