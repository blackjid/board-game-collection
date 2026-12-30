import { BaseUrlProvider } from "@/components/BaseUrlProvider";
import { getBaseUrl } from "@/lib/base-url";
import { getCurrentUser } from "@/lib/auth";
import { getSidebarOpen } from "@/lib/cookies.server";
import { SettingsLayoutClient } from "@/components/SettingsLayoutClient";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const currentUser = await getCurrentUser();

  // proxy.ts only sees that a cookie exists: a dead one ends up here.
  // /login does not redirect back unless the session is valid, so no loop.
  if (!currentUser) {
    redirect("/login?redirect=/settings");
  }

  // Redirect non-admin users to home
  if (currentUser.role !== "admin") {
    redirect("/?error=unauthorized");
  }

  return (
    <SettingsLayoutClient
      viewer={{ id: currentUser.id, name: currentUser.name, email: currentUser.email }}
      sidebarOpen={await getSidebarOpen()}
    >
      <BaseUrlProvider value={getBaseUrl()}>{children}</BaseUrlProvider>
    </SettingsLayoutClient>
  );
}
