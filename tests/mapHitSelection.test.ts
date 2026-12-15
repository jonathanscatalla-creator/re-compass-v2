import { describe, expect, it } from "vitest";
import {
  computeOrderedMapLayerIds,
  deduplicateMapHits,
  sortMapHitsByPriority,
  type HitLike,
} from "@/lib/spatial/mapHitSelection";
import { loadLayerManifest } from "@/services/layerFeatureService";

describe("MapLibre Hit Prioritization, Deduplication & Layer Z-Order", () => {
  it("prioritizes point/facility features above overlapping polygon layers", () => {
    const rawHits: HitLike[] = [
      { layer: { id: "fill-eco_kba" }, properties: { kbaId: 42, name: "Siargao KBA" } },
      { layer: { id: "fill-eco_wdpa_polygons" }, properties: { wdpaid: 9001, name: "SIPLAS" } },
      { layer: { id: "circle-tech_power_plants" }, properties: { id: "plant-1", facilityName: "Siargao Solar" } },
      { layer: { id: "circle-tech_doe_awarded_re" }, properties: { projectCode: "SGO-SOL-01", projectName: "Siargao Hybrid" } },
    ];

    const sorted = sortMapHitsByPriority(rawHits);
    expect(sorted.map((h) => h.layer?.id)).toEqual([
      "circle-tech_power_plants",
      "circle-tech_doe_awarded_re",
      "fill-eco_wdpa_polygons",
      "fill-eco_kba",
    ]);
  });

  it("deduplicates vector-tile fragments while preserving distinct overlapping layers", () => {
    const hits: HitLike[] = [
      { layer: { id: "circle-tech_power_plants" }, properties: { id: "p-1", facilityName: "Laguna FPV" } },
      { layer: { id: "fill-eco_kba" }, properties: { kbaId: 17, name: "Laguna de Bay KBA" } },
      { layer: { id: "fill-eco_kba" }, properties: { kbaId: 17, name: "Laguna de Bay KBA" } },
      { layer: { id: "fill-eco_wdpa_polygons" }, properties: { wdpaid: 55, name: "Taal / Laguna Reserve" } },
    ];

    const unique = deduplicateMapHits(sortMapHitsByPriority(hits));
    expect(unique).toHaveLength(3);
    expect(unique.map((u) => u.layer?.id)).toEqual([
      "circle-tech_power_plants",
      "fill-eco_wdpa_polygons",
      "fill-eco_kba",
    ]);
  });

  it("orders all polygon fills and lines strictly below circle/point layers and screening overlays", () => {
    const manifest = loadLayerManifest();
    const allLayers = manifest.categories.flatMap((c) => c.layers);
    const ordered = computeOrderedMapLayerIds(allLayers, () => true);

    const lastFillIdx = ordered.reduce((acc, id, idx) => (id.startsWith("fill-") ? idx : acc), -1);
    const firstLineIdx = ordered.findIndex((id) => id.startsWith("line-"));
    const lastLineIdx = ordered.reduce((acc, id, idx) => (id.startsWith("line-") ? idx : acc), -1);
    const firstCircleIdx = ordered.findIndex((id) => id.startsWith("circle-"));
    const lastCircleIdx = ordered.reduce((acc, id, idx) => (id.startsWith("circle-") ? idx : acc), -1);
    const firstScreeningIdx = ordered.findIndex((id) => id.startsWith("screening-"));

    expect(lastFillIdx).toBeGreaterThan(-1);
    expect(firstLineIdx).toBeGreaterThan(lastFillIdx);
    expect(firstCircleIdx).toBeGreaterThan(lastLineIdx);
    expect(firstScreeningIdx).toBeGreaterThan(lastCircleIdx);
    expect(ordered.indexOf("circle-tech_power_plants")).toBeGreaterThan(
      ordered.indexOf("circle-eco_wdpa_points")
    );
  });
});
