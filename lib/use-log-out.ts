"use client";

import { useRouter } from "next/navigation";

import { apiFetch } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";

export function useLogOut() {
  const router = useRouter();
  return async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (error) {
      toastError(error, "Sign out failed");
      return;
    }
    router.refresh();
  };
}
