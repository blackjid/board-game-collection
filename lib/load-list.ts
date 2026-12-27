import { cache } from "react";
import { getCurrentUser } from "@/lib/auth";
import { getCollectionBySlug } from "@/lib/collections";
import { canViewCollection, getVisibility } from "@/lib/visibility";

/**
 * The list behind a page and its metadata, loaded once per request.
 * `collection` is null when missing or hidden from this viewer.
 */
export const loadList = cache(async (slug: string, token?: string) => {
  const currentUser = await getCurrentUser();
  const found = await getCollectionBySlug(slug, await getVisibility(currentUser, token));
  const collection = found && canViewCollection(found, currentUser, token) ? found : null;
  return { currentUser, collection };
});
