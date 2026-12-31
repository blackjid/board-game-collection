import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { stopAnswersOf } from "@/lib/chat-jobs";
import { passwordError } from "@/lib/password-policy";
import { assertAdminRemains, exceptSession } from "@/lib/users";
import { isRole } from "@/lib/roles";
import { requireAdmin, hashPassword, getCurrentSessionId } from "@/lib/auth";
import { apiRoute, check, isOptionalText, readJson } from "@/lib/api-route";

// PATCH - Update a user (admin only)
export const PATCH = apiRoute(
  "An error occurred",
  async (request: NextRequest,
  { params }: { params: Promise<{ id: string }> }) => {
    const currentUser = await requireAdmin();
    const { id } = await params;

    const body = await readJson(request);
    const { name, role, password } = body;

    // Prevent admin from removing their own admin role
    if (currentUser.id === id && role && role !== "admin") {
      return NextResponse.json(
        { error: "You cannot remove your own admin role" },
        { status: 400 }
      );
    }

    if (role && !isRole(role)) {
      return NextResponse.json(
        { error: "Invalid role" },
        { status: 400 }
      );
    }

    check(isOptionalText(name, 100), "Name must be at most 100 characters");

    const updateData: {
      name?: string | null;
      role?: string;
      passwordHash?: string;
    } = {};

    if (name !== undefined) {
      updateData.name = name || null;
    }

    if (role) {
      updateData.role = role as string;
    }

    if (password) {
      const invalidPassword = passwordError(password);
      if (invalidPassword) {
        return NextResponse.json({ error: invalidPassword }, { status: 400 });
      }
      updateData.passwordHash = await hashPassword(password as string);
    }

    // A new password ends the user's sessions, all but the one making the change
    const currentSessionId = updateData.passwordHash ? await getCurrentSessionId() : null;

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          ...updateData,
          ...(updateData.passwordHash && {
            sessions: { deleteMany: exceptSession(currentSessionId) },
          }),
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          createdAt: true,
        },
      });
      await assertAdminRemains(tx, currentUser.id);
      return updated;
    });

    return NextResponse.json({ user });
  },
  "User not found"
);

// DELETE - Delete a user (admin only)
export const DELETE = apiRoute(
  "An error occurred",
  async (request: NextRequest,
  { params }: { params: Promise<{ id: string }> }) => {
    const currentUser = await requireAdmin();
    const { id } = await params;

    // Prevent admin from deleting themselves
    if (currentUser.id === id) {
      return NextResponse.json(
        { error: "You cannot delete your own account" },
        { status: 400 }
      );
    }

    // Delete user's sessions first, then the user
    await prisma.$transaction(async (tx) => {
      await tx.session.deleteMany({
        where: { userId: id },
      });

      await tx.user.delete({
        where: { id },
      });

      await assertAdminRemains(tx, currentUser.id);
    });
    await stopAnswersOf(id);

    return NextResponse.json({ success: true });
  },
  "User not found"
);
