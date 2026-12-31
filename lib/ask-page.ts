import { notFound, redirect } from "next/navigation";
import { askEnabled } from "./ai-key";
import { canAsk } from "./ai-settings";
import { getCurrentUser } from "./auth";
import { canManageCollection } from "./roles";

/** Who asks, for the pages of "Ask". Signed out: to the login. Without "Ask": not found */
export async function requireAskPage(path: string) {
  if (!askEnabled()) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?redirect=${encodeURIComponent(path)}`);
  if (!(await canAsk(user))) notFound();
  return user;
}

/** The same for the pages of rulebooks, which only those who may change them see */
export async function requireRulebookPage(path: string) {
  const user = await requireAskPage(path);
  if (!canManageCollection(user)) notFound();
  return user;
}
