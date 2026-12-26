import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { denyUnlessUser } from "@/lib/api-auth";
import { listSavedLocations, createSavedLocation } from "@/lib/locations";
import type { CreateSavedLocationInput } from "@/types/play";
import { apiRoute, checkLength, readJson } from "@/lib/api-route";

/**
 * GET /api/locations
 * List all saved locations
 */
export const GET = apiRoute(
  "Failed to list locations",
  async () => {
    const denied = await denyUnlessUser();
    if (denied) return denied;

    const locations = await listSavedLocations();
    return NextResponse.json({ locations });
  }
);

/**
 * POST /api/locations
 * Create a new saved location
 * Body: { name: string, latitude: number, longitude: number }
 */
export const POST = apiRoute(
  "Failed to create location",
  async (request: NextRequest) => {
    await requireAuth();
    const body = await readJson<CreateSavedLocationInput>(request);

    // Validation
    checkLength(body.name, "Name", 200);
    if (typeof body.name !== "string" || body.name.trim() === "") {
      return NextResponse.json(
        { error: "Name is required" },
        { status: 400 }
      );
    }

    if (typeof body.latitude !== "number" || typeof body.longitude !== "number") {
      return NextResponse.json(
        { error: "Valid latitude and longitude are required" },
        { status: 400 }
      );
    }

    // Validate coordinate ranges
    if (body.latitude < -90 || body.latitude > 90) {
      return NextResponse.json(
        { error: "Latitude must be between -90 and 90" },
        { status: 400 }
      );
    }

    if (body.longitude < -180 || body.longitude > 180) {
      return NextResponse.json(
        { error: "Longitude must be between -180 and 180" },
        { status: 400 }
      );
    }

    const location = await createSavedLocation(body);
    return NextResponse.json({ location }, { status: 201 });
  }
);
