import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { apiRoute, check, isOptionalText, readJson } from "@/lib/api-route";

// PATCH - Change your own display name. Nothing else: email and role are the admin's
export const PATCH = apiRoute(
  "Could not save your name",
  async (request: NextRequest) => {
    const { id } = await requireAuth();
    const { name } = await readJson(request, { maxBytes: 4096 });

    check(name !== undefined, "Name is required");
    check(isOptionalText(name, 100), "Name must be at most 100 characters");

    const user = await prisma.user.update({
      where: { id },
      data: { name: name?.trim() || null },
      select: { name: true },
    });

    return NextResponse.json({ user });
  },
  "User not found"
);
