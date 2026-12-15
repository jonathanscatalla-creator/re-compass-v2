import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/adminAuth";
import { resolveRequestTier } from "@/lib/auth/tierAuth";
import {
  createPlant,
  listPlantRows,
  listPlantsAsGeoJsonForTier,
  type PlantMetadataInput,
} from "@/services/plantAuditService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format");

    if (format === "rows") {
      const admin = await requireAdminAuth(req);
      if (!admin) {
        return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
      }
      const includeDeleted = searchParams.get("includeDeleted") === "1";
      const rows = await listPlantRows({ includeDeleted });
      return NextResponse.json({ items: rows, total: rows.length });
    }

    const tier = await resolveRequestTier(req);
    const fc = await listPlantsAsGeoJsonForTier(tier);
    return NextResponse.json(fc, {
      headers: {
        "X-Compass-Access-Tier": tier,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load power plants from database.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json(
        { error: "Administrator sign-in is required to add power plants." },
        { status: 401 }
      );
    }

    const body = (await req.json()) as {
      data?: PlantMetadataInput;
      changedBy?: string;
      reason?: string;
    };

    if (!body.data?.name?.trim() || body.data.latitude == null || body.data.longitude == null) {
      return NextResponse.json(
        { error: "Missing required fields: name, latitude, longitude." },
        { status: 400 }
      );
    }

    const result = await createPlant(
      body.data,
      body.changedBy?.trim() || admin.email,
      body.reason?.trim() || "Created via Admin Database Console"
    );

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create power plant.";
    const status = msg.includes("Latitude") || msg.includes("Longitude") || msg.includes("required") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
