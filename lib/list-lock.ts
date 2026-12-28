import { HttpError } from "@/lib/http-error";

/** A locked list keeps its games until it is unlocked: a guard against mistakes, not a permission */
export function assertUnlocked(list: { name: string; isLocked: boolean }, what = "add or remove games") {
  if (list.isLocked) throw new HttpError(`"${list.name}" is locked. Unlock it to ${what}.`, 409);
}
