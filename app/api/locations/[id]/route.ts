import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { denyUnlessUser } from "@/lib/api-auth";
import { getSavedLocation, updateSavedLocation, deleteSavedLocation } from "@/lib/locations";
import { apiRoute, checkLength, readJson } from "@/lib/api-route";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/locations/[id]
 * Get a single saved location
 */
export const GET = apiRoute(
  "Failed to get location",
  async (request: NextRequest, { params }: RouteParams) => {
    const denied = await denyUnlessUser();
    if (denied) return denied;

    const { id } = await params;
    const location = await getSavedLocation(id);

    if (!location) {
      return NextResponse.json(
        { error: "Location not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ location });
  }
);

/**
 * PATCH /api/locations/[id]
 * Update a saved location
 */
export const PATCH = apiRoute(
  "Failed to update location",
  async (request: NextRequest, { params }: RouteParams) => {
    await requireAdmin();
    const { id } = await params;
    const body = await readJson(request);

    const { name, latitude, longitude } = body;

    // Validate that at least one field is provided
    if (name === undefined && latitude === undefined && longitude === undefined) {
      return NextResponse.json(
        { error: "At least one field (name, latitude, longitude) is required" },
        { status: 400 }
      );
    }

    // Validate name if provided
    checkLength(name, "Name", 200);
    if (name !== undefined && (!name || typeof name !== "string" || name.trim().length === 0)) {
      return NextResponse.json(
        { error: "Name must be a non-empty string" },
        { status: 400 }
      );
    }

    // Validate coordinates if provided
    if (latitude !== undefined && (typeof latitude !== "number" || latitude < -90 || latitude > 90)) {
      return NextResponse.json(
        { error: "Latitude must be a number between -90 and 90" },
        { status: 400 }
      );
    }

    if (longitude !== undefined && (typeof longitude !== "number" || longitude < -180 || longitude > 180)) {
      return NextResponse.json(
        { error: "Longitude must be a number between -180 and 180" },
        { status: 400 }
      );
    }

    const location = await updateSavedLocation(id, {
      ...(name !== undefined && { name: name as string }),
      ...(latitude !== undefined && { latitude: latitude as number }),
      ...(longitude !== undefined && { longitude: longitude as number }),
    });

    if (!location) {
      return NextResponse.json(
        { error: "Location not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ location });
  },
  "Location not found"
);

/**
 * DELETE /api/locations/[id]
 * Delete a saved location
 */
export const DELETE = apiRoute(
  "Failed to delete location",
  async (request: NextRequest, { params }: RouteParams) => {
    await requireAdmin();
    const { id } = await params;

    const deleted = await deleteSavedLocation(id);

    if (!deleted) {
      return NextResponse.json(
        { error: "Location not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  },
  "Location not found"
);
