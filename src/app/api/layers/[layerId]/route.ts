import { NextRequest, NextResponse } from "next/server";
import { canViewUnmaskedAncestralForTier, resolveRequestTier } from "@/lib/auth/tierAuth";
import { getLayerDefinition, getLayerGeoJsonForTier } from "@/services/layerFeatureService";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ layerId: string }> }
) {
  try {
    const { layerId } = await context.params;
    const def = getLayerDefinition(layerId);
    if (!def) {
      return NextResponse.json({ error: "Spatial layer not found." }, { status: 404 });
    }
    const tier = await resolveRequestTier(req);
    const fc = await getLayerGeoJsonForTier(layerId, tier);
    return NextResponse.json(fc, {
      headers: {
        "X-Compass-Access-Tier": tier,
        "X-Compass-Community-Shield": canViewUnmaskedAncestralForTier(tier)
          ? "unmasked"
          : "1km-grid",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load spatial layer.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
