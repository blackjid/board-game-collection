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

export const displayNameOf = (user: { name: string | null; email: string }) => user.name || user.email.split("@")[0];

/** What stands in an avatar */
export const displayInitial = (user: { name: string | null; email: string }) =>
  displayNameOf(user).charAt(0).toUpperCase();

/** "1 play", "2 plays" */
export const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`
