import { NextRequest, NextResponse } from "next/server";
import { getLayerDefinition, getMergedLayerGeoJson } from "@/services/layerFeatureService";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ layerId: string }> }
) {
  try {
    const { layerId } = await context.params;
    const def = getLayerDefinition(layerId);
    if (!def) {
      return NextResponse.json({ error: "Spatial layer not found." }, { status: 404 });
    }
    const fc = await getMergedLayerGeoJson(layerId);
    return NextResponse.json(fc);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load spatial layer.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
