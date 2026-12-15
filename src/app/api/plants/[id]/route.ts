import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/adminAuth";
import { resolveRequestTier } from "@/lib/auth/tierAuth";
import {
  deletePlant,
  getPlantById,
  getPlantHistory,
  restorePlant,
  sanitizePlantRowForTier,
  updatePlant,
  verifyAuditChain,
  type PlantMetadataInput,
} from "@/services/plantAuditService";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const plant = await getPlantById(id);
    if (!plant) {
      return NextResponse.json({ error: "Power plant not found." }, { status: 404 });
    }
    const tier = await resolveRequestTier(req);
    return NextResponse.json(
      { plant: sanitizePlantRowForTier(plant, tier), accessTier: tier },
      { headers: { "X-Compass-Access-Tier": tier } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to fetch power plant.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json(
        { error: "Administrator sign-in is required to modify power plant metadata." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const body = (await req.json()) as {
      action?: "restore";
      updatedData?: Partial<PlantMetadataInput>;
      changedBy?: string;
      reason?: string;
    };

    if (body.action === "restore") {
      const { plant, revision } = await restorePlant(
        id,
        body.changedBy?.trim() || admin.email,
        body.reason?.trim() || "Restored by administrator"
      );
      const [verification, history] = await Promise.all([
        verifyAuditChain(id),
        getPlantHistory(id),
      ]);
      return NextResponse.json({ plant, revision, verification, history });
    }

    if (!body.reason?.trim()) {
      return NextResponse.json(
        { error: "A change reason is required to record a cryptographic revision." },
        { status: 400 }
      );
    }

    const { plant, revision } = await updatePlant(
      id,
      body.updatedData || {},
      body.changedBy?.trim() || admin.email,
      body.reason.trim()
    );

    const [verification, history] = await Promise.all([
      verifyAuditChain(id),
      getPlantHistory(id),
    ]);

    return NextResponse.json({ plant, revision, verification, history });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update power plant.";
    const status = msg.includes("not found")
      ? 404
      : msg.includes("Latitude") || msg.includes("Longitude") || msg.includes("required")
      ? 400
      : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json(
        { error: "Administrator sign-in is required to remove power plants." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    let reason = "Removed via Admin Database Console";
    let changedBy = admin.email;
    try {
      const body = (await req.json()) as { reason?: string; changedBy?: string };
      if (body.reason?.trim()) reason = body.reason.trim();
      if (body.changedBy?.trim()) changedBy = body.changedBy.trim();
    } catch {
      // Allow DELETE without JSON body
    }

    const { plant, revision } = await deletePlant(id, changedBy, reason);
    return NextResponse.json({ ok: true, plant, revision });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to remove power plant.";
    const status = msg.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
