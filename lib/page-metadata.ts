import type { Metadata } from "next";
import { getBaseUrl } from "@/lib/base-url";

export const SITE_NAME = "Board Game Collection";

interface ShareMetadata {
  title: string;
  description?: string;
  /** Path of the page for canonical and og:url. Never one that carries a share token */
  path?: string;
  image?: string | null;
}

/**
 * Title and link preview of a page. Pass only what the viewer may see: link
 * preview bots are anonymous viewers.
 */
export function pageMetadata({ title, description, path, image }: ShareMetadata): Metadata {
  const base = getBaseUrl();
  const url = base && path ? `${base}${path}` : undefined;
  return {
    title,
    description,
    alternates: url ? { canonical: url } : undefined,
    // Replaces the root layout's openGraph as a whole
    openGraph: {
      siteName: SITE_NAME,
      type: "website",
      title,
      description,
      url,
      images: image ? [image] : undefined,
    },
  };
}

/** Cut long text at a word, for a description */
export function summarize(text: string | null | undefined, max = 160): string | undefined {
  const flat = text?.replace(/\s+/g, " ").trim();
  if (!flat) return undefined;
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${space > 0 ? cut.slice(0, space) : cut}…`;
}
