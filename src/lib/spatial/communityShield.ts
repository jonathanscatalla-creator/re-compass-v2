import * as turf from "@turf/turf";
import type { Feature, FeatureCollection, Geometry, Polygon } from "geojson";
import { canViewUnmaskedAncestralForTier } from "@/lib/auth/tierCapabilities";
import type { AccessTier, LayerDefinition } from "@/lib/types";

function snapCoordinateToGrid(value: number, stepDeg = 0.01): number {
  return Number((Math.round(value / stepDeg) * stepDeg).toFixed(4));
}

function buildMaskedPolygonProperties(
  rawProps: Record<string, unknown> | null | undefined,
  cellSizeKm: number
): Record<string, unknown> {
  const p = rawProps || {};
  const safeProps: Record<string, unknown> = {
    name: "Ancestral / Customary Sensitivity Zone (1km Community Shield)",
    designation: p.designation
      ? "Indigenous / Community Conserved Area (Masked)"
      : undefined,
    safeguardGuidance:
      typeof p.safeguardGuidance === "string" && p.safeguardGuidance.trim()
        ? p.safeguardGuidance
        : "Protected customary/ancestral area. Exact boundaries masked under Community Shield; initiate NCIP Living Consent (FPIC) screening.",
    maskedByCommunityShield: true,
    customaryTerritory: true,
    gridResolutionKm: cellSizeKm,
  };
  if (typeof p.marineType === "string") safeProps.marineType = p.marineType;
  if (typeof p.iucnCat === "string") safeProps.iucnCat = p.iucnCat;
  if (typeof p.region === "string") safeProps.region = p.region;
  if (typeof p.islandGroup === "string") safeProps.islandGroup = p.islandGroup;
  // Remove undefined keys cleanly
  return Object.fromEntries(Object.entries(safeProps).filter(([, v]) => v !== undefined));
}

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
  if (canViewUnmaskedAncestralForTier(tier)) {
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
            properties: buildMaskedPolygonProperties(
              feature.properties as Record<string, unknown> | undefined,
              cellSizeKm
            ),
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

/**
 * Server-side layer-aware Community Shield sanitizer:
 * - For `layer.communityShield === true` (e.g., CADT/CALT), generalizes all features to 1 km cells
 *   and strips identifying names/IDs on Tier 1 and Tier 2.
 * - For any other layer (e.g., WDPA polygons/points), generalizes any feature tagged with
 *   `customaryTerritory` or `sensitiveCoordinates` while leaving public baseline features intact.
 * - Tier 3 (Regulator) and Admin receive unmasked features.
 */
export function maskCustomaryFeaturesInCollection(
  fc: FeatureCollection<Geometry>,
  layer: Pick<LayerDefinition, "id" | "communityShield">,
  tier: AccessTier,
  cellSizeKm = 1.0
): FeatureCollection<Geometry> {
  if (canViewUnmaskedAncestralForTier(tier)) {
    return fc;
  }

  if (layer.communityShield) {
    return applyCommunityShield(fc, tier, cellSizeKm);
  }

  const outputFeatures: Feature<Geometry>[] = [];
  for (const feature of fc.features) {
    if (!feature.geometry) continue;
    const props = (feature.properties || {}) as Record<string, unknown>;
    const isSensitiveCustomary = Boolean(props.customaryTerritory || props.sensitiveCoordinates);

    if (!isSensitiveCustomary) {
      outputFeatures.push(feature);
      continue;
    }

    if (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon") {
      const maskedPolyFc = applyCommunityShield(
        { type: "FeatureCollection", features: [feature] },
        tier,
        cellSizeKm
      );
      outputFeatures.push(...maskedPolyFc.features);
    } else if (feature.geometry.type === "Point") {
      const [lng, lat] = feature.geometry.coordinates;
      outputFeatures.push({
        type: "Feature",
        properties: buildMaskedPolygonProperties(props, cellSizeKm),
        geometry: {
          type: "Point",
          coordinates: [snapCoordinateToGrid(Number(lng)), snapCoordinateToGrid(Number(lat))],
        },
      });
    }
  }

  return {
    type: "FeatureCollection",
    features: outputFeatures,
  };
}

