import { requireAuth } from "./auth";
import { canAsk } from "./ai-settings";
import { AuthError, HttpError } from "./http-error";
import { canManageCollection } from "./roles";

/** Who is asking. 401 when signed out; 404 when "Ask" is off or not for this person */
export async function requireAsker() {
  const user = await requireAuth();
  if (!(await canAsk(user))) throw new HttpError("Not found", 404);
  return user;
}

/** Someone with "Ask" who may also change its rulebooks. 403 for others */
export async function requireRulebookEditor() {
  const user = await requireAuth();
  if (!canManageCollection(user)) throw new AuthError("Forbidden");
  if (!(await canAsk(user))) throw new HttpError("Not found", 404);
  return user;
}
