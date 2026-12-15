import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { applyCommunityShield } from "@/lib/spatial/communityShield";
import { runSpatialScreening } from "@/lib/spatial/screening";
import {
  buildGeoHierarchyFromPowerPlants,
  classifyProjectStatus,
  classifyTechnology,
  filterByProjectStatus,
  filterByTechnology,
  filterFeaturesByGeo,
  filterPowerPlantsByGeo,
} from "@/lib/spatial/geoFilter";
import { runHorizonPlantQuery } from "@/lib/spatial/horizonQuery";
import { classifyFeatureSensitivity } from "@/lib/spatial/sensitivityClassifier";
import type { LayerManifest, LoadedGeoJsonMap } from "@/lib/types";
import type { FeatureCollection, Geometry, Polygon } from "geojson";

const LAYERS_DIR = path.resolve(process.cwd(), "public/data/layers");
const manifest = JSON.parse(
  fs.readFileSync(path.join(LAYERS_DIR, "manifest.json"), "utf8")
) as LayerManifest;

function loadLayers(): LoadedGeoJsonMap {
  const map: LoadedGeoJsonMap = {};
  for (const cat of manifest.categories) {
    for (const l of cat.layers) {
      const p = path.join(LAYERS_DIR, l.file);
      if (fs.existsSync(p)) {
        map[l.id] = JSON.parse(fs.readFileSync(p, "utf8")) as FeatureCollection<Geometry>;
      }
    }
  }
  return map;
}

describe("RE Compass Spatial Screening & Community Shield", () => {
  const loaded = loadLayers();

  it("returns NO-GO when polygon intersects Siargao NIPAS / CADT core and masks CADT on Tier 1", () => {
    const siargaoPoly: Polygon = {
      type: "Polygon",
      coordinates: [[[126.01, 9.85], [126.04, 9.85], [126.04, 9.82], [126.01, 9.82], [126.01, 9.85]]],
    };

    const result = runSpatialScreening(siargaoPoly, manifest, loaded, "tier1_public");
    expect(result.areaHa).toBeGreaterThan(500);
    expect(result.verdict).toBe("NO-GO");
    expect(result.corridorName).toBe("Siargao Island");
    const cadtFinding = result.findings.find((f) => f.layerId === "ten_cadt");
    expect(cadtFinding).toBeDefined();
    expect(cadtFinding?.maskedByCommunityShield).toBe(true);
  });

  it("returns CONDITIONAL / HIGH-RISK for Laguna de Bay floating solar inside municipal fishery", () => {
    const ldbPoly: Polygon = {
      type: "Polygon",
      coordinates: [[[121.25, 14.41], [121.28, 14.41], [121.28, 14.38], [121.25, 14.38], [121.25, 14.41]]],
    };
    const result = runSpatialScreening(ldbPoly, manifest, loaded, "tier1_public");
    expect(result.verdict).toBe("CONDITIONAL / HIGH-RISK");
    expect(result.findings.some((f) => f.layerId === "ten_municipal_waters")).toBe(true);
  });

  it("returns LOW-CONFLICT for a site outside all sensitive baselines", () => {
    const openPoly: Polygon = {
      type: "Polygon",
      coordinates: [[[120.50, 15.50], [120.52, 15.50], [120.52, 15.48], [120.50, 15.48], [120.50, 15.50]]],
    };
    const result = runSpatialScreening(openPoly, manifest, loaded, "tier1_public");
    expect(result.verdict).toBe("LOW-CONFLICT");
    expect(result.findings.length).toBe(0);
  });

  it("generalizes CADT polygons to 1km grid on Tier 1 Public and keeps raw polygons on Tier 3 Regulator", () => {
    const rawCadt = loaded["ten_cadt"];
    const masked = applyCommunityShield(rawCadt, "tier1_public", 1.0);
    const unmasked = applyCommunityShield(rawCadt, "tier3_regulator", 1.0);

    expect(masked.features.length).toBeGreaterThan(rawCadt.features.length);
    expect(masked.features[0].properties?.maskedByCommunityShield).toBe(true);
    expect(unmasked.features.length).toBe(rawCadt.features.length);
  });

  it("filters power plants across 4 nested geographic levels (Island Group -> Region -> Province -> Municipality)", () => {
    const sampleFc: FeatureCollection<Geometry> = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { grid: "Luzon", region: "Region IV-A", province: "Laguna", municipality: "Calamba" },
          geometry: { type: "Point", coordinates: [121.16, 14.21] },
        },
        {
          type: "Feature",
          properties: { grid: "Visayas", region: "Region VI", province: "Guimaras", municipality: "San Lorenzo" },
          geometry: { type: "Point", coordinates: [122.71, 10.58] },
        },
      ],
    };

    const hierarchy = buildGeoHierarchyFromPowerPlants(sampleFc);
    expect(hierarchy.islandGroups).toEqual(["Luzon", "Visayas", "Mindanao"]);
    expect(hierarchy.provincesByRegion["Region VI"]).toContain("Guimaras");
    expect(hierarchy.municipalitiesByProvince["Guimaras"]).toContain("San Lorenzo");

    const visayasOnly = filterPowerPlantsByGeo(sampleFc, {
      islandGroups: ["Visayas"],
      regions: ["Region VI"],
      provinces: ["Guimaras"],
      municipalities: ["San Lorenzo"],
    });
    expect(visayasOnly.features.length).toBe(1);
    expect(visayasOnly.features[0].properties?.province).toBe("Guimaras");

    const multiProv = filterPowerPlantsByGeo(sampleFc, {
      islandGroups: [],
      regions: [],
      provinces: ["Laguna", "Guimaras"],
      municipalities: [],
    });
    expect(multiProv.features.length).toBe(2);
  });

  it("answers Horizon spatial chat queries against the live 465-plant inventory", () => {
    const powerPlants = loaded["tech_power_plants"];
    expect(powerPlants?.features.length).toBeGreaterThan(400);

    const bataanCoal = runHorizonPlantQuery("show the number of operational coal plants in Bataan", powerPlants);
    expect(bataanCoal.count).toBeGreaterThan(0);
    expect(bataanCoal.totalInstalledMw).toBeGreaterThan(500);
    expect(bataanCoal.answer.toLowerCase()).toContain("bataan");
    expect(bataanCoal.answer.toLowerCase()).toContain("coal");
  });

  it("loads WDPA protected area shapefiles (polygons & points) and filters them by Region and Province", () => {
    const wdpaPolys = loaded["eco_wdpa_polygons"];
    const wdpaPoints = loaded["eco_wdpa_points"];
    expect(wdpaPolys?.features.length).toBe(308);
    expect(wdpaPoints?.features.length).toBe(144);
    expect(wdpaPolys.features.some((f) => f.properties?.marineType === "Marine")).toBe(true);
    expect(wdpaPolys.features.some((f) => f.properties?.customaryTerritory)).toBe(true);

    const palawanPolys = filterFeaturesByGeo(
      wdpaPolys,
      { islandGroups: ["Luzon"], regions: ["Region IV-B"], provinces: ["Palawan"], municipalities: [] },
      false
    );
    expect(palawanPolys.features.length).toBeGreaterThan(0);
    expect(palawanPolys.features.every((f) => f.properties?.province === "Palawan")).toBe(true);
  });

  it("loads all 315 Updated KBAs (Feb 2026) and filters multi-province KBAs by Region/Province", () => {
    const kbas = loaded["eco_kba"];
    expect(kbas?.features.length).toBe(315);
    const carKbas = filterFeaturesByGeo(
      kbas,
      { islandGroups: ["Luzon"], regions: ["CAR"], provinces: ["Benguet", "Kalinga"], municipalities: [] },
      false
    );
    expect(carKbas.features.length).toBeGreaterThan(0);
  });

  it("loads all 1,242 DOE Awarded RE contracts with Barangay/Municipality OSM centroids and filters by Region/Province", () => {
    const doeRe = loaded["tech_doe_awarded_re"];
    expect(doeRe?.features.length).toBe(1242);
    const hasBarangayCentroid = doeRe.features.some(
      (f) => f.properties?.coordinateBasis === "Barangay Centroid (OSM)"
    );
    const hasMuniCentroid = doeRe.features.some(
      (f) => f.properties?.coordinateBasis === "Municipality/City Centroid (OSM)"
    );
    expect(hasBarangayCentroid).toBe(true);
    expect(hasMuniCentroid).toBe(true);
  });

  it("classifies and filters power plants and DOE RE pipeline projects by status", () => {
    expect(classifyProjectStatus("Commercial Operation")).toBe("operational");
    expect(classifyProjectStatus("Committed")).toBe("committed");
    expect(classifyProjectStatus("Indicative")).toBe("indicative");
    expect(classifyProjectStatus("Development Stage")).toBe("development");
    expect(classifyProjectStatus("Pre-Development")).toBe("pre_development");

    const doeRe = loaded["tech_doe_awarded_re"];
    const preDevOnly = filterByProjectStatus(doeRe, ["pre_development"]);
    const devOnly = filterByProjectStatus(doeRe, ["development"]);
    const opOnly = filterByProjectStatus(doeRe, ["operational"]);
    expect(preDevOnly.features.length).toBeGreaterThan(0);
    expect(devOnly.features.length).toBeGreaterThan(0);
    expect(opOnly.features.length).toBeGreaterThan(0);
    expect(preDevOnly.features.length + devOnly.features.length + opOnly.features.length).toBe(1242);
  });

  it("classifies and filters power plants and DOE RE contracts by technology type", () => {
    expect(classifyTechnology("Solar")).toBe("solar");
    expect(classifyTechnology("Biomass (Own-Use)")).toBe("biomass");
    expect(classifyTechnology("Oil-Based (SPUG)")).toBe("oil_diesel");

    const doeRe = loaded["tech_doe_awarded_re"];
    const solarWind = filterByTechnology(doeRe, ["solar", "wind"]);
    expect(solarWind.features.length).toBe(499 + 259);
  });

  it("classifies sensitive-area overlaps and reclassifies operational plants using approval insights", () => {
    // Proposed project inside Siargao NIPAS / CADT -> NO-GO
    const proposedSiargao = classifyFeatureSensitivity({
      coordinates: [126.02, 9.84],
      name: "Proposed Siargao Solar",
      rawStatus: "Pre-Development",
      fuelType: "Solar",
      loadedLayers: loaded,
      tier: "tier1_public",
    });
    expect(proposedSiargao.proximity).toBe("inside");
    expect(proposedSiargao.tier).toBe("NO-GO");

    // Operational Mount Apo Geothermal -> Reclassified as Grandfathered / Legacy (Excision)
    const mtApo = classifyFeatureSensitivity({
      coordinates: [125.25, 7.01],
      name: "Mount Apo Geothermal (M1 & M2)",
      rawStatus: "Operational",
      fuelType: "Geothermal",
      loadedLayers: loaded,
      tier: "tier1_public",
    });
    expect(mtApo.tier).toBe("OPERATIONAL — GRANDFATHERED / LEGACY");
    expect(mtApo.pathwaySummary).toContain("RA 9237");

    // Operational Nabas Wind -> Reclassified as Permitted (MUZ / Brownfield)
    const nabas = classifyFeatureSensitivity({
      coordinates: [122.02, 11.83],
      name: "Nabas Wind Project (Phases 1 & 2)",
      rawStatus: "Operational",
      fuelType: "Wind",
      loadedLayers: loaded,
      tier: "tier1_public",
    });
    expect(nabas.tier).toBe("OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)");
    expect(nabas.pathwaySummary).toContain("SAPA");
  });

  it("unifies DOE Awarded RE Service Contracts with power plants in manifest, geo hierarchy, and Horizon queries", () => {
    const technicalCat = manifest.categories.find((c) => c.id === "technical");
    const doeLayer = technicalCat?.layers.find((l) => l.id === "tech_doe_awarded_re");
    const plantLayer = technicalCat?.layers.find((l) => l.id === "tech_power_plants");
    expect(doeLayer?.mergedIntoLayerId).toBe("tech_power_plants");
    expect(doeLayer?.hiddenInLayerDrawer).toBe(true);
    expect(plantLayer?.hiddenInLayerDrawer).toBe(true);

    const visibleTechLayers = (technicalCat?.layers || []).filter(
      (l) => !l.hiddenInLayerDrawer && !l.mergedIntoLayerId
    );
    expect(visibleTechLayers.some((l) => l.id === "tech_doe_awarded_re")).toBe(false);
    expect(visibleTechLayers.some((l) => l.id === "tech_power_plants")).toBe(false);
    expect(visibleTechLayers.map((l) => l.id)).toEqual(["tech_resource_zones", "tech_substations"]);

    const powerPlants = loaded["tech_power_plants"];
    const doeRe = loaded["tech_doe_awarded_re"];
    const hierarchy = buildGeoHierarchyFromPowerPlants(powerPlants, doeRe);
    expect(hierarchy.municipalitiesByProvince["Pangasinan"]).toContain("Bugallon");

    const combined: FeatureCollection<Geometry> = {
      type: "FeatureCollection",
      features: [...powerPlants.features, ...doeRe.features],
    };
    const preDevSolar = runHorizonPlantQuery("Show pre-development solar in Isabela", combined);
    expect(preDevSolar.count).toBeGreaterThan(0);
    expect(preDevSolar.totalInstalledMw).toBeGreaterThan(0);
    expect(preDevSolar.appliedFilters).toContain("Status: Pre-Development");
    expect(preDevSolar.appliedFilters).toContain("Fuel: Solar");
  });
});
