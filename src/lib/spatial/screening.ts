import * as turf from "@turf/turf";
import type { Feature, Geometry, MultiPolygon, Point, Polygon } from "geojson";
import { canViewUnmaskedAncestralForTier } from "@/lib/auth/tierCapabilities";
import type {
  AccessTier,
  LayerManifest,
  LoadedGeoJsonMap,
  OverlapFinding,
  ScreeningResult,
  ScreeningVerdict,
} from "@/lib/types";

export const INDICATIVE_GUIDANCE_DISCLAIMER =
  "Indicative Upstream Decision Support Only: Screening verdicts (NO-GO, CONDITIONAL / HIGH-RISK, LOW-CONFLICT) are preliminary analytical guidance and do not constitute statutory determinations, DENR ECCs, PAMB clearances, or NCIP Living Consent (FPIC).";

/**
 * Computes real geodesic area (ha) and spatial overlaps against all loaded sensitivity layers
 * using Turf.js, returning a deterministic upstream safeguarding verdict.
 */
export function runSpatialScreening(
  drawnGeometry: Polygon | Point,
  manifest: LayerManifest,
  loadedLayers: LoadedGeoJsonMap,
  tier: AccessTier
): ScreeningResult {
  const isPolygon = drawnGeometry.type === "Polygon";
  const drawnFeature: Feature<Polygon | Point> = {
    type: "Feature",
    properties: {},
    geometry: drawnGeometry,
  };

  const areaSqm = isPolygon ? turf.area(drawnFeature as Feature<Polygon>) : 0;
  const areaHa = Number((areaSqm / 10000).toFixed(2));
  const centroidFeat = isPolygon
    ? turf.centroid(drawnFeature as Feature<Polygon>)
    : (drawnFeature as Feature<Point>);
  const centroid: [number, number] = [
    Number(centroidFeat.geometry.coordinates[0].toFixed(5)),
    Number(centroidFeat.geometry.coordinates[1].toFixed(5)),
  ];

  // Detect nearest pilot corridor
  let corridorName: string | undefined;
  let minDist = Infinity;
  for (const c of manifest.corridors) {
    const d = turf.distance(centroidFeat, turf.point(c.center), { units: "kilometers" });
    if (d < minDist && d < 75) {
      minDist = d;
      corridorName = c.name;
    }
  }

  const findings: OverlapFinding[] = [];
  const allLayers = manifest.categories.flatMap((cat) => cat.layers);

  for (const layer of allLayers) {
    if (layer.sensitivity === "informational") continue;
    const fc = loadedLayers[layer.id];
    if (!fc || !fc.features?.length) continue;

    for (const feat of fc.features) {
      if (!feat.geometry) continue;
      if (feat.geometry.type !== "Polygon" && feat.geometry.type !== "MultiPolygon") continue;

      const polyFeat = feat as Feature<Polygon | MultiPolygon>;
      let intersects = false;
      let overlapHa = 0;
      let overlapPct = 0;

      try {
        if (isPolygon) {
          intersects = turf.booleanIntersects(drawnFeature as Feature<Polygon>, polyFeat);
          if (intersects) {
            const inter = turf.intersect(
              turf.featureCollection([drawnFeature as Feature<Polygon>, polyFeat as Feature<Polygon>])
            );
            if (inter) {
              const interAreaSqm = turf.area(inter);
              overlapHa = Number((interAreaSqm / 10000).toFixed(2));
              overlapPct = areaSqm > 0 ? Number(((interAreaSqm / areaSqm) * 100).toFixed(1)) : 0;
            }
          }
        } else {
          intersects = turf.booleanPointInPolygon(drawnFeature as Feature<Point>, polyFeat);
        }
      } catch {
        try {
          intersects = turf.booleanIntersects(drawnFeature as Feature<Geometry>, polyFeat);
        } catch {
          intersects = false;
        }
      }

      if (intersects) {
        const isMasked = Boolean(
          (layer.communityShield || feat.properties?.customaryTerritory || feat.properties?.maskedByCommunityShield) &&
            !canViewUnmaskedAncestralForTier(tier)
        );
        const isSimulated = Boolean(layer.simulated);
        findings.push({
          layerId: layer.id,
          layerName: layer.name,
          category: layer.category,
          sensitivity: layer.sensitivity,
          featureName: isMasked
            ? "Ancestral / Customary Sensitivity Zone (Masked — 1km Community Shield)"
            : String(feat.properties?.name || layer.name),
          overlapHa,
          overlapPct,
          safeguardGuidance: String(feat.properties?.safeguardGuidance || layer.description),
          maskedByCommunityShield: isMasked,
          provenance: isSimulated ? "simulated" : "official",
          isSimulated,
          sourceAttribution: layer.sourceAttribution,
        });
      }
    }
  }

  findings.sort((a, b) => {
    if (a.sensitivity === b.sensitivity) return b.overlapHa - a.overlapHa;
    return a.sensitivity === "no_go" ? -1 : 1;
  });

  const hasNoGo = findings.some((f) => f.sensitivity === "no_go");
  const hasConditional = findings.some((f) => f.sensitivity === "conditional");

  let verdict: ScreeningVerdict = "LOW-CONFLICT";
  let summaryHeadline =
    "Indicative screen: no statutory exclusion or high-sensitivity overlaps detected in loaded baselines. Verify LGU CLUP zoning, official DENR/NCIP records, and initiate early community dialogue.";

  if (hasNoGo) {
    verdict = "NO-GO";
    summaryHeadline =
      "Indicative screen: footprint intersects statutory strict protection (WDPA/E-NIPAS) or ancestral/customary domains requiring Living Consent (NCIP FPIC). Relocation or exclusion is strongly advised before committing capital.";
  } else if (hasConditional) {
    verdict = "CONDITIONAL / HIGH-RISK";
    summaryHeadline =
      "Indicative screen: footprint overlaps ecologically or socially sensitive commons (KBA, MPA, 15-km municipal fishing waters, shoreline buffer, or prime agricultural land). Embedded safeguards and statutory agency clearances are required.";
  }

  return {
    id: `scr-${Date.now()}`,
    createdAt: new Date().toISOString(),
    geometryType: drawnGeometry.type,
    geometry: drawnGeometry,
    areaHa,
    centroid,
    verdict,
    summaryHeadline,
    findings,
    corridorName,
    provenanceDisclaimer: INDICATIVE_GUIDANCE_DISCLAIMER,
  };
}
