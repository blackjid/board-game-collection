import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { askEnabled } from "@/lib/ai-key";
import { getCurrentUser } from "@/lib/auth";
import { SettingsClient } from "./SettingsClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  // Pages render beside their layout, not after its check
  const user = await getCurrentUser();
  if (user?.role !== "admin") redirect(user ? "/?error=unauthorized" : "/login?redirect=/settings");

  return (
    <SettingsClient
      currentUser={{ id: user.id, email: user.email, name: user.name, role: user.role }}
      askEnabled={askEnabled()}
    />
  );
}
