import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentSessionId, requireAuth } from "@/lib/auth";
import { exceptSession } from "@/lib/users";
import { apiRoute } from "@/lib/api-route";

// DELETE - Sign out your other devices
export const DELETE = apiRoute("Could not sign out other devices", async () => {
  const { id } = await requireAuth();
  const { count } = await prisma.session.deleteMany({
    where: { userId: id, ...exceptSession(await getCurrentSessionId()) },
  });
  return NextResponse.json({ count });
});
