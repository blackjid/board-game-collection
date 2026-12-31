import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentSessionId, getCurrentUser } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getPlayerIdOfUser } from "@/lib/players";
import { exceptSession } from "@/lib/users";
import { ProfileClient } from "@/components/ProfileClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?redirect=/profile");
  }

  const otherSessions = await prisma.session.count({
    where: {
      userId: user.id,
      expiresAt: { gt: new Date() },
      ...exceptSession(await getCurrentSessionId()),
    },
  });

  return (
    <ProfileClient
      userId={user.id}
      name={user.name}
      email={user.email}
      role={user.role}
      otherSessions={otherSessions}
      playerId={await getPlayerIdOfUser(user.id)}
    />
  );
}
