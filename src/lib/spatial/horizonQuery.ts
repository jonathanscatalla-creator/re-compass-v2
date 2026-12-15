import type { Feature, FeatureCollection, Geometry } from "geojson";
import {
  inferIslandGroup,
  inferRegion,
  normalizeProvinceName,
  type GeoFilterState,
} from "@/lib/spatial/geoFilter";

export interface HorizonQueryMatch {
  plantCode: string;
  facilityName: string;
  fuelType: string;
  status: string;
  province: string;
  municipality: string;
  installedMw: number;
  dependableMw: number;
  coordinates: [number, number];
}

export interface HorizonQueryResult {
  query: string;
  answer: string;
  count: number;
  totalInstalledMw: number;
  totalDependableMw: number;
  appliedFilters: string[];
  suggestedGeoFilter?: Partial<GeoFilterState>;
  matchedFeatures: FeatureCollection<Geometry>;
  topMatches: HorizonQueryMatch[];
}

const FUEL_KEYWORDS: { label: string; patterns: RegExp[] }[] = [
  { label: "Coal", patterns: [/\bcoal\b/i] },
  { label: "Solar", patterns: [/\bsolar\b/i, /\bfpv\b/i, /\bphotovoltaic\b/i] },
  { label: "Wind", patterns: [/\bwind\b/i, /\bosw\b/i] },
  { label: "Hydro", patterns: [/\bhydro\b/i, /\bhydropower\b/i] },
  { label: "Geothermal", patterns: [/\bgeothermal\b/i] },
  { label: "Biomass", patterns: [/\bbiomass\b/i] },
  { label: "Natural Gas", patterns: [/\bnatural\s*gas\b/i, /\blng\b/i, /\bgas\b/i] },
  { label: "Oil / Diesel", patterns: [/\boil\b/i, /\bdiesel\b/i, /\bbunker\b/i, /\bdpp\b/i] },
];

const STATUS_KEYWORDS: { label: string; patterns: RegExp[] }[] = [
  { label: "Pre-Development", patterns: [/\bpre[\s-]?development\b/i] },
  { label: "Development", patterns: [/\bdevelopment\b/i] },
  { label: "Operational", patterns: [/\boperational\b/i, /\boperating\b/i, /\bactive\b/i, /\bcommercial operation\b/i] },
  { label: "Committed", patterns: [/\bcommitted\b/i, /\bplanned\b/i, /\bunder construction\b/i] },
  { label: "Indicative", patterns: [/\bindicative\b/i] },
  { label: "Standby", patterns: [/\bstandby\b/i] },
];

export function runHorizonPlantQuery(
  rawQuery: string,
  powerPlantsFc: FeatureCollection<Geometry> | undefined
): HorizonQueryResult {
  const query = rawQuery.trim();

  if (!powerPlantsFc || !powerPlantsFc.features.length) {
    return {
      query,
      answer: "Power plant inventory data is still loading. Please try again in a moment.",
      count: 0,
      totalInstalledMw: 0,
      totalDependableMw: 0,
      appliedFilters: [],
      matchedFeatures: { type: "FeatureCollection", features: [] },
      topMatches: [],
    };
  }

  // Extract unique provinces, municipalities, regions from dataset
  const provinces = new Set<string>();
  const municipalities = new Set<string>();
  const regions = new Set<string>();

  for (const f of powerPlantsFc.features) {
    const p = f.properties || {};
    const prov = normalizeProvinceName(String(p.province || ""));
    const reg = inferRegion(String(p.region || ""), prov);
    const muni = String(p.municipality || "").trim();
    if (prov) provinces.add(prov);
    if (muni) municipalities.add(muni);
    if (reg && reg !== "Unclassified") regions.add(reg);
  }

  // Detect fuel filter
  const matchedFuel = FUEL_KEYWORDS.find((fk) => fk.patterns.some((rx) => rx.test(query)));

  // Detect status filter
  const matchedStatus = STATUS_KEYWORDS.find((sk) => sk.patterns.some((rx) => rx.test(query)));

  // Detect SPUG / Off-grid filter
  const wantsOffGrid = /\boff[\s-]?grid\b/i.test(query) || /\bspug\b/i.test(query) || /\bmissionary\b/i.test(query);

  // Detect Island Group
  let matchedIsland = "";
  if (/\bluzon\b/i.test(query)) matchedIsland = "Luzon";
  else if (/\bvisayas\b/i.test(query)) matchedIsland = "Visayas";
  else if (/\bmindanao\b/i.test(query)) matchedIsland = "Mindanao";

  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matchesTerm = (term: string) =>
    new RegExp(`\\b${escapeRegex(term)}\\b`, "i").test(query);

  // Detect Region (match longest first, e.g., Region IV-A before Region IV)
  const sortedRegions = Array.from(regions).sort((a, b) => b.length - a.length);
  const matchedRegion = sortedRegions.find((r) => matchesTerm(r));

  // Detect Province (match longest first, word-boundary safe)
  const sortedProvinces = Array.from(provinces).sort((a, b) => b.length - a.length);
  const matchedProvince = sortedProvinces.find((prov) => matchesTerm(prov));

  // Detect Municipality/City (match longest first, word-boundary safe, avoid matching province name)
  const sortedMunis = Array.from(municipalities)
    .filter((m) => m.length >= 4)
    .sort((a, b) => b.length - a.length);
  const matchedMunicipality = sortedMunis.find(
    (m) =>
      matchesTerm(m) &&
      (!matchedProvince || m.toLowerCase() !== matchedProvince.toLowerCase())
  );

  const appliedFilters: string[] = [];
  if (matchedStatus) appliedFilters.push(`Status: ${matchedStatus.label}`);
  if (matchedFuel) appliedFilters.push(`Fuel: ${matchedFuel.label}`);
  if (wantsOffGrid) appliedFilters.push("Grid: Off-Grid / SPUG");
  if (matchedIsland) appliedFilters.push(`Island: ${matchedIsland}`);
  if (matchedRegion) appliedFilters.push(`Region: ${matchedRegion}`);
  if (matchedProvince) appliedFilters.push(`Province: ${matchedProvince}`);
  if (matchedMunicipality) appliedFilters.push(`Municipality: ${matchedMunicipality}`);

  const matches: Feature<Geometry>[] = powerPlantsFc.features.filter((f) => {
    const p = f.properties || {};
    const prov = normalizeProvinceName(String(p.province || ""));
    const reg = inferRegion(String(p.region || ""), prov);
    const isl = inferIslandGroup(String(p.islandGroup || p.grid || ""), reg);
    const muni = String(p.municipality || "").trim();
    const fuelStr = `${p.fuelType || ""} ${p.technology || ""}`.toLowerCase();
    const statusStr = String(p.status || p.stage || "").toLowerCase();
    const gridStr = `${p.grid || ""} ${p.sourceSheet || ""} ${p.sourceLabel || ""}`.toLowerCase();

    if (matchedFuel) {
      if (matchedFuel.label === "Oil / Diesel") {
        if (!/(oil|diesel|bunker|spug)/i.test(fuelStr)) return false;
      } else if (!matchedFuel.patterns.some((rx) => rx.test(fuelStr))) {
        return false;
      }
    }

    if (matchedStatus) {
      if (matchedStatus.label === "Operational") {
        if (
          statusStr &&
          !/(operational|commercial operation|ecc issued|certificate of non-coverage)/i.test(statusStr)
        ) {
          return false;
        }
      } else if (matchedStatus.label === "Pre-Development") {
        if (!/pre[\s-]?development/i.test(statusStr)) return false;
      } else if (matchedStatus.label === "Development") {
        if (!/\bdevelopment\b/i.test(statusStr) || /pre[\s-]?development/i.test(statusStr)) {
          return false;
        }
      } else if (!matchedStatus.patterns.some((rx) => rx.test(statusStr))) {
        return false;
      }
    }

    if (wantsOffGrid && !/(off-grid|spug|missionary)/i.test(gridStr)) return false;
    if (matchedIsland && isl !== matchedIsland) return false;
    if (matchedRegion && reg !== matchedRegion) return false;
    if (matchedProvince && prov.toLowerCase() !== matchedProvince.toLowerCase()) return false;
    if (matchedMunicipality && muni.toLowerCase() !== matchedMunicipality.toLowerCase()) return false;

    return true;
  });

  let totalInstalledMw = 0;
  let totalDependableMw = 0;
  const topMatches: HorizonQueryMatch[] = matches
    .map((f) => {
      const p = f.properties || {};
      const inst = Number(p.installedMw || 0);
      const pot = Number(p.potentialMw || 0);
      const effectiveMw = Number.isFinite(inst) && inst > 0 ? inst : Number.isFinite(pot) ? pot : 0;
      const dep = Number(p.dependableMw || 0);
      totalInstalledMw += effectiveMw;
      if (Number.isFinite(dep)) totalDependableMw += dep;
      const coords: [number, number] =
        f.geometry.type === "Point"
          ? [f.geometry.coordinates[0], f.geometry.coordinates[1]]
          : [122.4, 12.2];
      return {
        plantCode: String(p.plantCode || p.projectCode || p.name || ""),
        facilityName: String(p.facilityName || p.projectName || p.name || "Unnamed Facility"),
        fuelType: String(p.fuelType || p.technology || "Unknown"),
        status: String(p.status || p.stage || "Operational"),
        province: normalizeProvinceName(String(p.province || "")),
        municipality: String(p.municipality || ""),
        installedMw: effectiveMw,
        dependableMw: Number.isFinite(dep) ? dep : 0,
        coordinates: coords,
      };
    })
    .sort((a, b) => b.installedMw - a.installedMw)
    .slice(0, 8);

  const scopeLabel = [
    matchedMunicipality,
    matchedProvince,
    matchedRegion,
    matchedIsland,
  ]
    .filter(Boolean)
    .join(", ") || "the Philippines";

  const typeLabel = [
    matchedStatus?.label.toLowerCase(),
    wantsOffGrid ? "off-grid / SPUG" : "",
    matchedFuel?.label.toLowerCase(),
    "power plant" + (matches.length === 1 ? "" : "s"),
  ]
    .filter(Boolean)
    .join(" ");

  const answer =
    matches.length === 0
      ? `Found 0 ${typeLabel} in ${scopeLabel} across the power plant inventory and DOE Awarded RE contracts.`
      : `Found ${matches.length} ${typeLabel} in ${scopeLabel}, totaling ${totalInstalledMw.toLocaleString(
          undefined,
          { maximumFractionDigits: 1 }
        )} MW${
          totalDependableMw > 0
            ? ` (${totalDependableMw.toLocaleString(undefined, { maximumFractionDigits: 1 })} MW dependable)`
            : ""
        }.`;

  const suggestedGeoFilter: Partial<GeoFilterState> = {};
  if (matchedProvince) {
    const reg = inferRegion("", matchedProvince);
    const isl = inferIslandGroup("", reg);
    suggestedGeoFilter.islandGroups = [isl];
    suggestedGeoFilter.regions = reg !== "Unclassified" ? [reg] : [];
    suggestedGeoFilter.provinces = [matchedProvince];
    suggestedGeoFilter.municipalities = matchedMunicipality ? [matchedMunicipality] : [];
  } else if (matchedRegion) {
    suggestedGeoFilter.islandGroups = [inferIslandGroup("", matchedRegion)];
    suggestedGeoFilter.regions = [matchedRegion];
    suggestedGeoFilter.provinces = [];
    suggestedGeoFilter.municipalities = [];
  } else if (matchedIsland) {
    suggestedGeoFilter.islandGroups = [matchedIsland];
    suggestedGeoFilter.regions = [];
    suggestedGeoFilter.provinces = [];
    suggestedGeoFilter.municipalities = [];
  }

  return {
    query,
    answer,
    count: matches.length,
    totalInstalledMw: Number(totalInstalledMw.toFixed(2)),
    totalDependableMw: Number(totalDependableMw.toFixed(2)),
    appliedFilters,
    suggestedGeoFilter: Object.keys(suggestedGeoFilter).length ? suggestedGeoFilter : undefined,
    matchedFeatures: { type: "FeatureCollection", features: matches },
    topMatches,
  };
}
