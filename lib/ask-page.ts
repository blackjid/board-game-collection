import { notFound, redirect } from "next/navigation";
import { askEnabled } from "./ai-key";
import { canAsk } from "./ai-settings";
import { getCurrentUser } from "./auth";

/** Who asks, for the pages of "Ask". Signed out: to the login. Without "Ask": not found */
export async function requireAskPage(path: string) {
  if (!askEnabled()) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?redirect=${encodeURIComponent(path)}`);
  if (!(await canAsk(user))) notFound();
  return user;
}
