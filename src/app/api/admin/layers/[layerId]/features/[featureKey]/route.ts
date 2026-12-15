import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/adminAuth";
import {
  deleteLayerFeature,
  getLayerDefinition,
  modifyLayerFeature,
  restoreLayerFeature,
} from "@/services/layerFeatureService";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ layerId: string; featureKey: string }> }
) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
    }

    const { layerId, featureKey } = await context.params;
    const decodedKey = decodeURIComponent(featureKey);
    if (!getLayerDefinition(layerId)) {
      return NextResponse.json({ error: "Spatial layer not found." }, { status: 404 });
    }

    const body = (await req.json()) as {
      action?: "restore";
      properties?: Record<string, unknown>;
      geometry?: unknown;
      changedBy?: string;
      reason?: string;
    };

    if (body.action === "restore") {
      await restoreLayerFeature(
        layerId,
        decodedKey,
        body.changedBy?.trim() || admin.email,
        body.reason?.trim() || "Restored to baseline by administrator"
      );
      return NextResponse.json({ ok: true });
    }

    if (!body.reason?.trim()) {
      return NextResponse.json({ error: "A change reason is required." }, { status: 400 });
    }

    const updated = await modifyLayerFeature(
      layerId,
      decodedKey,
      body.properties || {},
      body.geometry,
      body.changedBy?.trim() || admin.email,
      body.reason.trim()
    );

    return NextResponse.json({ feature: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update feature metadata.";
    const status = msg.includes("not found")
      ? 404
      : msg.includes("required") ||
        msg.includes("must be") ||
        msg.includes("Invalid") ||
        msg.includes("out of range")
      ? 400
      : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ layerId: string; featureKey: string }> }
) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
    }

    const { layerId, featureKey } = await context.params;
    const decodedKey = decodeURIComponent(featureKey);
    if (!getLayerDefinition(layerId)) {
      return NextResponse.json({ error: "Spatial layer not found." }, { status: 404 });
    }

    let reason = "Removed via Admin Database Console";
    let changedBy = admin.email;
    try {
      const body = (await req.json()) as { reason?: string; changedBy?: string };
      if (body.reason?.trim()) reason = body.reason.trim();
      if (body.changedBy?.trim()) changedBy = body.changedBy.trim();
    } catch {
      // Allow empty body DELETE
    }

    await deleteLayerFeature(layerId, decodedKey, changedBy, reason);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to remove feature.";
    const status = msg.includes("not found") ? 404 : msg.includes("Invalid") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
