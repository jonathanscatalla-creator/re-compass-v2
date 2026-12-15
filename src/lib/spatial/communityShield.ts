import * as turf from "@turf/turf";
import type { Feature, FeatureCollection, Geometry, Polygon } from "geojson";
import type { AccessTier } from "@/lib/types";

/**
 * Community Shield:
 * On Tier 1 Public (and Tier 2 LGU unless explicitly authorized), exact ancestral/customary
 * coordinates are never exposed. Instead, sensitive polygons are generalized into a 1km x 1km
 * square grid so upstream planners can flag sensitivity without revealing exact community sites.
 */
export function applyCommunityShield(
  fc: FeatureCollection<Geometry>,
  tier: AccessTier,
  cellSizeKm = 1.0
): FeatureCollection<Geometry> {
  if (tier === "tier3_regulator" || tier === "admin") {
    return fc;
  }

  const maskedFeatures: Feature<Polygon>[] = [];

  for (const feature of fc.features) {
    if (!feature.geometry) continue;
    const geomType = feature.geometry.type;
    if (geomType !== "Polygon" && geomType !== "MultiPolygon") continue;

    const bbox = turf.bbox(feature);
    const grid = turf.squareGrid(bbox, cellSizeKm, { units: "kilometers" });

    for (const cell of grid.features) {
      try {
        if (turf.booleanIntersects(cell, feature as Feature<Polygon>)) {
          maskedFeatures.push({
            type: "Feature",
            properties: {
              name: "Ancestral / Customary Sensitivity Zone (1km Community Shield)",
              safeguardGuidance:
                feature.properties?.safeguardGuidance ||
                "Protected customary/ancestral area. Exact boundaries masked under Community Shield; initiate NCIP Living Consent (FPIC) screening.",
              maskedByCommunityShield: true,
              gridResolutionKm: cellSizeKm,
            },
            geometry: cell.geometry,
          });
        }
      } catch {
        // skip degenerate cell
      }
    }
  }

  return {
    type: "FeatureCollection",
    features: maskedFeatures,
  };
}
