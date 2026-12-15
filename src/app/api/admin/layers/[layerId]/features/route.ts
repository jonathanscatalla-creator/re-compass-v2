import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/adminAuth";
import {
  addLayerFeature,
  getLayerDefinition,
  listAdminLayerFeatures,
  type FeatureMutationState,
} from "@/services/layerFeatureService";

export const dynamic = "force-dynamic";

const ALLOWED_FILTERS = new Set(["all", "baseline", "modified", "added", "deleted"]);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ layerId: string }> }
) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
    }

    const { layerId } = await context.params;
    if (!getLayerDefinition(layerId)) {
      return NextResponse.json({ error: "Spatial layer not found." }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const rawFilter = searchParams.get("filter") || "all";
    const filter = (ALLOWED_FILTERS.has(rawFilter) ? rawFilter : "all") as
      | "all"
      | FeatureMutationState;
    const page = Number(searchParams.get("page") || "1") || 1;
    const pageSize = Number(searchParams.get("pageSize") || "25") || 25;

    const result = await listAdminLayerFeatures(layerId, {
      search,
      filter,
      page,
      pageSize,
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to list layer features.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ layerId: string }> }
) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
    }

    const { layerId } = await context.params;
    if (!getLayerDefinition(layerId)) {
      return NextResponse.json({ error: "Spatial layer not found." }, { status: 404 });
    }

    const body = (await req.json()) as {
      properties?: Record<string, unknown>;
      geometry?: unknown;
      changedBy?: string;
      reason?: string;
    };

    if (!body.reason?.trim()) {
      return NextResponse.json({ error: "A change reason is required." }, { status: 400 });
    }

    const created = await addLayerFeature(
      layerId,
      body.properties || {},
      body.geometry,
      body.changedBy?.trim() || admin.email,
      body.reason.trim()
    );

    return NextResponse.json({ feature: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to add feature.";
    const status =
      msg.includes("required") ||
      msg.includes("must be") ||
      msg.includes("out of range") ||
      msg.includes("Unsupported") ||
      msg.includes("cannot have")
        ? 400
        : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
