import { NextRequest, NextResponse } from "next/server";
import type { Point, Polygon } from "geojson";
import {
  canExportClupForTier,
  canViewUnmaskedAncestralForTier,
  resolveRequestTier,
} from "@/lib/auth/tierAuth";
import { runSpatialScreening } from "@/lib/spatial/screening";
import type { LoadedGeoJsonMap } from "@/lib/types";
import { getLayerGeoJsonForTier, loadLayerManifest } from "@/services/layerFeatureService";

export const dynamic = "force-dynamic";

function isValidScreeningGeometry(geom: unknown): geom is Polygon | Point {
  if (!geom || typeof geom !== "object" || Array.isArray(geom)) return false;
  const g = geom as { type?: unknown; coordinates?: unknown };
  if (g.type === "Point") {
    return (
      Array.isArray(g.coordinates) &&
      g.coordinates.length >= 2 &&
      Number.isFinite(Number(g.coordinates[0])) &&
      Number.isFinite(Number(g.coordinates[1])) &&
      Math.abs(Number(g.coordinates[0])) <= 180 &&
      Math.abs(Number(g.coordinates[1])) <= 90
    );
  }
  if (g.type === "Polygon") {
    if (!Array.isArray(g.coordinates) || !Array.isArray(g.coordinates[0])) return false;
    return g.coordinates[0].length >= 4;
  }
  return false;
}

export async function POST(req: NextRequest) {
  let body: {
    geometry?: unknown;
    exportClup?: boolean;
  };
  try {
    body = (await req.json()) as {
      geometry?: unknown;
      exportClup?: boolean;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  try {
    const tier = await resolveRequestTier(req);

    if (body.exportClup && !canExportClupForTier(tier)) {
      return NextResponse.json(
        {
          error:
            "CLUP screening JSON export requires Tier 2 (LGU/Planner), Tier 3 (Regulator), or Administrator clearance.",
        },
        { status: 403 }
      );
    }

    if (!isValidScreeningGeometry(body.geometry)) {
      return NextResponse.json(
        { error: "Please provide a valid GeoJSON Polygon or Point geometry for screening." },
        { status: 400 }
      );
    }

    const manifest = loadLayerManifest();
    const screeningLayers = manifest.categories
      .flatMap((cat) => cat.layers)
      .filter((layer) => layer.sensitivity !== "informational");

    const entries = await Promise.all(
      screeningLayers.map(async (layer) => {
        const fc = await getLayerGeoJsonForTier(layer.id, tier);
        return [layer.id, fc] as const;
      })
    );
    const loadedLayers: LoadedGeoJsonMap = Object.fromEntries(entries);

    const result = runSpatialScreening(body.geometry, manifest, loadedLayers, tier);
    const exportAllowed = canExportClupForTier(tier);
    const unmaskedView = canViewUnmaskedAncestralForTier(tier);

    return NextResponse.json(
      {
        result,
        accessTier: tier,
        exportAllowed,
        unmaskedAncestralActive: unmaskedView,
        exportPayload: body.exportClup
          ? {
              ...result,
              accessTier: tier,
              unmaskedAncestralActive: unmaskedView,
              exportedAt: new Date().toISOString(),
            }
          : undefined,
      },
      {
        headers: {
          "X-Compass-Access-Tier": tier,
          "X-Compass-Community-Shield": unmaskedView ? "unmasked" : "1km-grid",
        },
      }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Spatial screening failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
