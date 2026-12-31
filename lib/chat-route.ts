import { requireAuth } from "./auth";
import { canAsk } from "./ai-settings";
import { HttpError } from "./http-error";

/** Who is asking. 401 when signed out; 404 when "Ask" is off or not for this person */
export async function requireAsker() {
  const user = await requireAuth();
  if (!(await canAsk(user))) throw new HttpError("Not found", 404);
  return user;
}
