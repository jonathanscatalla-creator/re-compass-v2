import type { LayerDefinition } from "@/lib/types";

export const INSPECTABLE_LAYER_IDS = [
  "circle-tech_power_plants",
  "circle-tech_doe_awarded_re",
  "circle-tech_substations",
  "circle-eco_wdpa_points",
  "fill-eco_wdpa_polygons",
  "fill-eco_kba",
] as const;

export const HOVER_LAYER_IDS = [
  "circle-tech_power_plants",
  "circle-tech_doe_awarded_re",
  "circle-tech_substations",
  "circle-eco_wdpa_points",
  "fill-eco_wdpa_polygons",
  "fill-eco_kba",
  "fill-eco_nipas",
  "fill-eco_mpa",
  "fill-eco_shoreline",
  "fill-ten_cadt",
  "fill-ten_municipal_waters",
  "fill-ten_prime_agri",
] as const;

export const SCREENING_OVERLAY_LAYER_IDS = [
  "screening-fill",
  "screening-line",
  "screening-points",
] as const;

const LAYER_HIT_PRIORITY: Record<string, number> = {
  "circle-tech_power_plants": 1,
  "circle-tech_doe_awarded_re": 2,
  "circle-tech_substations": 3,
  "circle-eco_wdpa_points": 4,
  "fill-eco_wdpa_polygons": 5,
  "fill-eco_kba": 6,
  "fill-eco_nipas": 7,
  "fill-eco_mpa": 8,
  "fill-eco_shoreline": 9,
  "fill-ten_cadt": 10,
  "fill-ten_municipal_waters": 11,
  "fill-ten_prime_agri": 12,
};

export interface HitLike {
  layer?: { id?: string } | null;
  properties?: Record<string, unknown> | null;
}

export function getLayerHitPriority(layerId: string | undefined): number {
  if (!layerId) return 999;
  if (layerId in LAYER_HIT_PRIORITY) return LAYER_HIT_PRIORITY[layerId];
  if (layerId.startsWith("circle-")) return 20;
  if (layerId.startsWith("line-")) return 40;
  if (layerId.startsWith("fill-")) return 60;
  return 999;
}

/**
 * Sorts MapLibre queryRenderedFeatures hits so point/facility layers always
 * take priority over broad polygon fill layers when multiple layers overlap.
 */
export function sortMapHitsByPriority<T extends HitLike>(hits: readonly T[]): T[] {
  return hits
    .map((hit, index) => ({
      hit,
      index,
      rank: getLayerHitPriority(hit.layer?.id),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.hit);
}

/**
 * Deduplicates vector-tile split fragments of the same feature while preserving priority order.
 */
export function deduplicateMapHits<T extends HitLike>(hits: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];

  for (const hit of hits) {
    const layerId = hit.layer?.id || "unknown";
    const p = hit.properties || {};
    const identity =
      p.id ??
      p.projectCode ??
      p.plantCode ??
      p.wdpaid ??
      p.kbaId ??
      p.facilityName ??
      p.projectName ??
      p.name;

    const dedupeKey =
      identity !== undefined && identity !== null && String(identity).trim() !== ""
        ? `${layerId}::${String(identity).trim()}`
        : `${layerId}::idx-${unique.length}`;

    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    unique.push(hit);
  }

  return unique;
}

/**
 * Returns MapLibre layer IDs ordered strictly bottom-to-top:
 * 1. Polygon fills (fill-*)
 * 2. Polygon borders (line-*)
 * 3. Point / facility circles (circle-*), with power plants & DOE RE on top
 * 4. Active screening overlays (screening-fill, screening-line, screening-points)
 */
export function computeOrderedMapLayerIds(
  layers: readonly LayerDefinition[],
  hasLayer: (id: string) => boolean
): string[] {
  const fills: string[] = [];
  const lines: string[] = [];
  const secondaryCircles: string[] = [];
  const facilityCircles: string[] = [];

  for (const layer of layers) {
    if (layer.geometryType === "polygon") {
      const fillId = `fill-${layer.id}`;
      const lineId = `line-${layer.id}`;
      if (hasLayer(fillId)) fills.push(fillId);
      if (hasLayer(lineId)) lines.push(lineId);
    } else if (layer.geometryType === "point") {
      const circleId = `circle-${layer.id}`;
      if (!hasLayer(circleId)) continue;
      if (layer.powerPlantLayer || layer.id === "tech_doe_awarded_re") {
        facilityCircles.push(circleId);
      } else {
        secondaryCircles.push(circleId);
      }
    }
  }

  const screening: string[] = [];
  for (const id of SCREENING_OVERLAY_LAYER_IDS) {
    if (hasLayer(id)) screening.push(id);
  }

  return [...fills, ...lines, ...secondaryCircles, ...facilityCircles, ...screening];
}
