import type { Metadata } from "next";

import { AccountClient } from "@/components/AccountClient";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Account" };

/** On a phone, what the sidebar's foot has on wider windows. Visitors have it too */
export default async function AccountPage() {
  const user = await getCurrentUser();
  return <AccountClient user={user && { name: user.name, email: user.email, role: user.role }} />;
}
