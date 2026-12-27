import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { passwordError } from "@/lib/password-policy";
import { findUserByEmail, normalizeEmail } from "@/lib/users";
import { isRole } from "@/lib/roles";
import { requireAdmin, hashPassword } from "@/lib/auth";
import { apiRoute, check, isOptionalText, isText, readJson } from "@/lib/api-route";

// GET - List all users (admin only)
export const GET = apiRoute(
  "An error occurred",
  async () => {
    await requireAdmin();

    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        _count: { select: { loggedPlays: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ users });
  },
  "User not found"
);

// POST - Create a new user (admin only)
export const POST = apiRoute(
  "An error occurred",
  async (request: NextRequest) => {
    await requireAdmin();

    const body = await readJson(request);
    const { email, password, name, role } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    check(isText(email, 254), "Invalid email");
    check(isOptionalText(name, 100), "Name must be at most 100 characters");

    const invalidPassword = passwordError(password);
    if (invalidPassword) {
      return NextResponse.json({ error: invalidPassword }, { status: 400 });
    }

    if (role && !isRole(role)) {
      return NextResponse.json(
        { error: "Invalid role" },
        { status: 400 }
      );
    }

    // Check if email already exists
    const existingUser = await findUserByEmail(email);

    if (existingUser) {
      return NextResponse.json(
        { error: "Email already in use" },
        { status: 400 }
      );
    }

    // Hash password and create user
    const passwordHash = await hashPassword(password as string);
    const user = await prisma.user.create({
      data: {
        email: normalizeEmail(email),
        passwordHash,
        name: name || null,
        role: (role as string) || "user",
      },
    });

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
      },
    });
  },
  "User not found"
);
