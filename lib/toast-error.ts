import { toast } from "sonner";
import { errorMessage, isSessionExpired, loginHref } from "@/lib/api-client";

/** Toast for a failure with no dialog or form to show it in */
export function toastError(error: unknown, title: string) {
  if (isSessionExpired(error)) {
    toast.error("Your session has expired", {
      id: "session-expired",
      action: { label: "Sign in", onClick: () => window.location.assign(loginHref()) },
    });
    return;
  }
  toast.error(title, { description: errorMessage(error, "Please try again.") });
}
