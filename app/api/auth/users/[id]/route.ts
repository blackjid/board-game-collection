import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { passwordError } from "@/lib/password-policy";
import { assertAdminRemains } from "@/lib/users";
import { requireAdmin, hashPassword, getCurrentSessionId } from "@/lib/auth";

// PATCH - Update a user (admin only)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await requireAdmin();
    const { id } = await params;

    const body = await request.json();
    const { name, role, password } = body;

    // Prevent admin from removing their own admin role
    if (currentUser.id === id && role && role !== "admin") {
      return NextResponse.json(
        { error: "You cannot remove your own admin role" },
        { status: 400 }
      );
    }

    if (role && !["user", "admin"].includes(role)) {
      return NextResponse.json(
        { error: "Invalid role" },
        { status: 400 }
      );
    }

    const updateData: {
      name?: string | null;
      role?: string;
      passwordHash?: string;
    } = {};

    if (name !== undefined) {
      updateData.name = name || null;
    }

    if (role) {
      updateData.role = role;
    }

    if (password) {
      const invalidPassword = passwordError(password);
      if (invalidPassword) {
        return NextResponse.json({ error: invalidPassword }, { status: 400 });
      }
      updateData.passwordHash = await hashPassword(password);
    }

    // A new password ends the user's sessions, all but the one making the change
    const currentSessionId = updateData.passwordHash ? await getCurrentSessionId() : null;

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          ...updateData,
          ...(updateData.passwordHash && {
            sessions: {
              deleteMany: currentSessionId ? { id: { not: currentSessionId } } : {},
            },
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
  } catch (error) {
    if (error instanceof Error && error.message === "Forbidden") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Update user error:", error);
    return NextResponse.json(
      { error: "An error occurred" },
      { status: 500 }
    );
  }
}

// DELETE - Delete a user (admin only)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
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

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "Forbidden") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Delete user error:", error);
    return NextResponse.json(
      { error: "An error occurred" },
      { status: 500 }
    );
  }
}
