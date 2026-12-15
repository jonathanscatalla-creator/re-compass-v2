import type { FeatureCollection, Geometry } from "geojson";

export type IslandGroup = "Luzon" | "Visayas" | "Mindanao";

export type ProjectStatusBucket =
  | "operational"
  | "committed"
  | "indicative"
  | "development"
  | "pre_development"
  | "standby_other";

export type TechnologyBucket =
  | "solar"
  | "wind"
  | "hydro"
  | "geothermal"
  | "biomass"
  | "coal"
  | "natural_gas"
  | "oil_diesel";

export const TECHNOLOGY_OPTIONS: { id: TechnologyBucket; label: string; color: string }[] = [
  { id: "solar", label: "Solar", color: "#F59E0B" },
  { id: "wind", label: "Wind", color: "#015193" },
  { id: "hydro", label: "Hydro", color: "#0284C7" },
  { id: "geothermal", label: "Geothermal", color: "#10B981" },
  { id: "biomass", label: "Biomass", color: "#65A30D" },
  { id: "coal", label: "Coal", color: "#475569" },
  { id: "natural_gas", label: "Natural Gas", color: "#8B5CF6" },
  { id: "oil_diesel", label: "Oil / Diesel", color: "#E11D48" },
];

export function classifyTechnology(rawTech: string): TechnologyBucket | null {
  const s = (rawTech || "").trim().toLowerCase();
  if (!s) return null;
  if (s.includes("solar") || s.includes("fpv") || s.includes("pv")) return "solar";
  if (s.includes("wind")) return "wind";
  if (s.includes("hydro")) return "hydro";
  if (s.includes("geothermal")) return "geothermal";
  if (s.includes("biomass") || s.includes("biogas") || s.includes("waste-to-energy")) return "biomass";
  if (s.includes("coal")) return "coal";
  if (s.includes("natural gas") || s.includes("lng") || s.includes("gas")) return "natural_gas";
  if (s.includes("oil") || s.includes("diesel") || s.includes("bunker") || s.includes("spug")) return "oil_diesel";
  return null;
}

export function filterByTechnology(
  fc: FeatureCollection<Geometry>,
  selectedTechnologies: TechnologyBucket[]
): FeatureCollection<Geometry> {
  if (!selectedTechnologies.length) return fc;
  const allowed = new Set(selectedTechnologies);
  return {
    type: "FeatureCollection",
    features: fc.features.filter((f) => {
      const p = f.properties || {};
      const bucket = classifyTechnology(`${p.fuelType || ""} ${p.technology || ""}`);
      return bucket !== null && allowed.has(bucket);
    }),
  };
}

export const PROJECT_STATUS_OPTIONS: { id: ProjectStatusBucket; label: string }[] = [
  { id: "operational", label: "Operational" },
  { id: "committed", label: "Committed" },
  { id: "indicative", label: "Indicative" },
  { id: "development", label: "Development" },
  { id: "pre_development", label: "Pre-Development" },
  { id: "standby_other", label: "Standby / Other" },
];

export function classifyProjectStatus(rawStatus: string): ProjectStatusBucket {
  const s = (rawStatus || "").trim().toLowerCase();
  if (!s) return "standby_other";
  if (s.includes("pre-development") || s.includes("pre development")) return "pre_development";
  if (s.includes("development")) return "development";
  if (s.includes("committed") || s.includes("under construction")) return "committed";
  if (s.includes("indicative")) return "indicative";
  if (
    s.includes("operational") ||
    s.includes("commercial operation") ||
    s.includes("ecc issued") ||
    s.includes("certificate of non-coverage")
  ) {
    return "operational";
  }
  return "standby_other";
}

export function filterByProjectStatus(
  fc: FeatureCollection<Geometry>,
  selectedStatuses: ProjectStatusBucket[]
): FeatureCollection<Geometry> {
  if (!selectedStatuses.length) return fc;
  const allowed = new Set(selectedStatuses);
  return {
    type: "FeatureCollection",
    features: fc.features.filter((f) => {
      const p = f.properties || {};
      const raw = String(p.status || p.stage || "");
      return allowed.has(classifyProjectStatus(raw));
    }),
  };
}

export interface GeoFilterState {
  islandGroups: string[];
  regions: string[];
  provinces: string[];
  municipalities: string[];
}

export const EMPTY_GEO_FILTER: GeoFilterState = {
  islandGroups: [],
  regions: [],
  provinces: [],
  municipalities: [],
};

export interface GeoHierarchy {
  islandGroups: IslandGroup[];
  regionsByIsland: Record<string, string[]>;
  provincesByRegion: Record<string, string[]>;
  municipalitiesByProvince: Record<string, string[]>;
}

export const ISLAND_GROUP_BOUNDS: Record<IslandGroup, { center: [number, number]; zoom: number }> = {
  Luzon: { center: [121.2, 15.2], zoom: 6.4 },
  Visayas: { center: [123.6, 10.8], zoom: 7.2 },
  Mindanao: { center: [125.0, 7.6], zoom: 6.8 },
};

export const REGION_TO_ISLAND: Record<string, IslandGroup> = {
  "NCR": "Luzon",
  "CAR": "Luzon",
  "Region I": "Luzon",
  "Region II": "Luzon",
  "Region III": "Luzon",
  "Region IV-A": "Luzon",
  "Region IV-B": "Luzon",
  "Region V": "Luzon",
  "Region VI": "Visayas",
  "Region VII": "Visayas",
  "Region VIII": "Visayas",
  "NIR": "Visayas",
  "Region IX": "Mindanao",
  "Region X": "Mindanao",
  "Region XI": "Mindanao",
  "Region XII": "Mindanao",
  "Region XIII": "Mindanao",
  "CARAGA": "Mindanao",
  "BARMM": "Mindanao",
};

export const PROVINCE_TO_REGION: Record<string, string> = {
  // Luzon
  "Metro Manila": "NCR", "NCR": "NCR",
  "Abra": "CAR", "Apayao": "CAR", "Benguet": "CAR", "Ifugao": "CAR", "Kalinga": "CAR", "Mountain Province": "CAR",
  "Ilocos Norte": "Region I", "Ilocos Sur": "Region I", "La Union": "Region I", "Pangasinan": "Region I",
  "Batanes": "Region II", "Cagayan": "Region II", "Isabela": "Region II", "Nueva Vizcaya": "Region II", "Quirino": "Region II",
  "Aurora": "Region III", "Bataan": "Region III", "Bulacan": "Region III", "Nueva Ecija": "Region III", "Pampanga": "Region III", "Tarlac": "Region III", "Zambales": "Region III",
  "Batangas": "Region IV-A", "Cavite": "Region IV-A", "Laguna": "Region IV-A", "Quezon": "Region IV-A", "Rizal": "Region IV-A",
  "Marinduque": "Region IV-B", "Occidental Mindoro": "Region IV-B", "Oriental Mindoro": "Region IV-B", "Palawan": "Region IV-B", "Romblon": "Region IV-B",
  "Albay": "Region V", "Camarines Norte": "Region V", "Camarines Sur": "Region V", "Catanduanes": "Region V", "Masbate": "Region V", "Sorsogon": "Region V",
  // Visayas
  "Aklan": "Region VI", "Antique": "Region VI", "Capiz": "Region VI", "Guimaras": "Region VI", "Iloilo": "Region VI", "Negros Occidental": "Region VI",
  "Bohol": "Region VII", "Cebu": "Region VII", "Negros Oriental": "Region VII", "Siquijor": "Region VII",
  "Biliran": "Region VIII", "Eastern Samar": "Region VIII", "Leyte": "Region VIII", "Northern Samar": "Region VIII", "Samar": "Region VIII", "Southern Leyte": "Region VIII",
  // Mindanao
  "Zamboanga del Norte": "Region IX", "Zamboanga del Sur": "Region IX", "Zamboanga Sibugay": "Region IX",
  "Bukidnon": "Region X", "Camiguin": "Region X", "Lanao del Norte": "Region X", "Misamis Occidental": "Region X", "Misamis Oriental": "Region X",
  "Davao de Oro": "Region XI", "Davao del Norte": "Region XI", "Davao del Sur": "Region XI", "Davao Occidental": "Region XI", "Davao Oriental": "Region XI",
  "Cotabato": "Region XII", "North Cotabato": "Region XII", "Sarangani": "Region XII", "South Cotabato": "Region XII", "Sultan Kudarat": "Region XII",
  "Agusan del Norte": "Region XIII", "Agusan del Sur": "Region XIII", "Dinagat Islands": "Region XIII", "Surigao del Norte": "Region XIII", "Surigao del Sur": "Region XIII",
  "Basilan": "BARMM", "Lanao del Sur": "BARMM", "Maguindanao": "BARMM", "Maguindanao del Norte": "BARMM", "Maguindanao del Sur": "BARMM", "Sulu": "BARMM", "Tawi-Tawi": "BARMM",
};

export function normalizeProvinceName(raw: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  return s
    .replace(/^Occ\.\s*Mindoro/i, "Occidental Mindoro")
    .replace(/^Or\.\s*Mindoro/i, "Oriental Mindoro")
    .replace(/^Cam\.\s*Sur/i, "Camarines Sur")
    .replace(/^Cam\.\s*Norte/i, "Camarines Norte")
    .replace(/^Mis\.\s*Or\.?/i, "Misamis Oriental")
    .replace(/^Mis\.\s*Occ\.?/i, "Misamis Occidental")
    .replace(/^Neg\.\s*Occ\.?/i, "Negros Occidental")
    .replace(/^Neg\.\s*Or\.?/i, "Negros Oriental")
    .replace(/^N\.\s*Samar/i, "Northern Samar")
    .replace(/^E\.\s*Samar/i, "Eastern Samar")
    .replace(/^W\.\s*Samar/i, "Samar")
    .replace(/\s*\([^)]*\)/g, "")
    .trim();
}

export function inferRegion(rawRegion: string, rawProvince: string): string {
  const r = (rawRegion || "").trim();
  if (r && REGION_TO_ISLAND[r]) return r;
  if (/caraga/i.test(r)) return "Region XIII";
  if (/barmm|armm/i.test(r)) return "BARMM";
  if (/ncr|metro manila/i.test(r)) return "NCR";
  const prov = normalizeProvinceName(rawProvince);
  if (prov && PROVINCE_TO_REGION[prov]) return PROVINCE_TO_REGION[prov];
  return r || "Unclassified";
}

export function inferIslandGroup(rawGrid: string, region: string): IslandGroup {
  if (region && REGION_TO_ISLAND[region]) return REGION_TO_ISLAND[region];
  const g = (rawGrid || "").toLowerCase();
  if (g.includes("visayas")) return "Visayas";
  if (g.includes("mindanao")) return "Mindanao";
  return "Luzon";
}

export function buildGeoHierarchyFromPowerPlants(
  fc: FeatureCollection<Geometry> | undefined,
  ...extraFcs: (FeatureCollection<Geometry> | undefined)[]
): GeoHierarchy {
  const regionsByIslandSet: Record<string, Set<string>> = {
    Luzon: new Set(["NCR", "CAR", "Region I", "Region II", "Region III", "Region IV-A", "Region IV-B", "Region V"]),
    Visayas: new Set(["Region VI", "Region VII", "Region VIII"]),
    Mindanao: new Set(["Region IX", "Region X", "Region XI", "Region XII", "Region XIII", "BARMM"]),
  };
  const provincesByRegionSet: Record<string, Set<string>> = {};
  const municipalitiesByProvinceSet: Record<string, Set<string>> = {};

  const addTuple = (island: IslandGroup, region: string, province: string, municipality: string) => {
    if (!region) return;
    regionsByIslandSet[island]?.add(region);
    if (province) {
      if (!provincesByRegionSet[region]) provincesByRegionSet[region] = new Set();
      provincesByRegionSet[region].add(province);
      if (municipality) {
        if (!municipalitiesByProvinceSet[province]) municipalitiesByProvinceSet[province] = new Set();
        municipalitiesByProvinceSet[province].add(municipality);
      }
    }
  };

  // Seed pilot corridor municipalities so they are always selectable
  addTuple("Luzon", "Region IV-A", "Rizal", "Binangonan");
  addTuple("Luzon", "Region IV-A", "Rizal", "Pililla");
  addTuple("Luzon", "Region IV-A", "Laguna", "Calamba");
  addTuple("Visayas", "Region VI", "Guimaras", "San Lorenzo");
  addTuple("Visayas", "Region VI", "Guimaras", "Buenavista");
  addTuple("Luzon", "Region V", "Camarines Sur", "Calabanga");
  addTuple("Luzon", "Region V", "Camarines Sur", "Tinambac");
  addTuple("Luzon", "Region V", "Camarines Norte", "Mercedes");
  addTuple("Mindanao", "Region XIII", "Surigao del Norte", "Dapa");
  addTuple("Mindanao", "Region XIII", "Surigao del Norte", "Del Carmen");

  for (const collection of [fc, ...extraFcs]) {
    if (!collection?.features) continue;
    for (const f of collection.features) {
      const p = f.properties || {};
      const prov = normalizeProvinceName(String(p.province || ""));
      const reg = inferRegion(String(p.region || ""), prov);
      const isl = inferIslandGroup(String(p.islandGroup || p.grid || ""), reg);
      const muni = String(p.municipality || "").trim();
      if (reg !== "Unclassified") {
        addTuple(isl, reg, prov, muni);
      }
    }
  }

  const regionsByIsland: Record<string, string[]> = {};
  for (const [k, s] of Object.entries(regionsByIslandSet)) {
    regionsByIsland[k] = Array.from(s).sort();
  }
  const provincesByRegion: Record<string, string[]> = {};
  for (const [k, s] of Object.entries(provincesByRegionSet)) {
    provincesByRegion[k] = Array.from(s).sort();
  }
  const municipalitiesByProvince: Record<string, string[]> = {};
  for (const [k, s] of Object.entries(municipalitiesByProvinceSet)) {
    municipalitiesByProvince[k] = Array.from(s).sort();
  }

  return {
    islandGroups: ["Luzon", "Visayas", "Mindanao"],
    regionsByIsland,
    provincesByRegion,
    municipalitiesByProvince,
  };
}

export function filterFeaturesByGeo(
  fc: FeatureCollection<Geometry>,
  filter: GeoFilterState,
  includeMunicipality = true
): FeatureCollection<Geometry> {
  const hasIsland = filter.islandGroups.length > 0;
  const hasRegion = filter.regions.length > 0;
  const hasProvince = filter.provinces.length > 0;
  const hasMuni = includeMunicipality && filter.municipalities.length > 0;

  if (!hasIsland && !hasRegion && !hasProvince && !hasMuni) {
    return fc;
  }

  const islandSet = new Set(filter.islandGroups);
  const regionSet = new Set(filter.regions);
  const provSet = new Set(filter.provinces.map((p) => p.toLowerCase()));
  const muniSet = new Set(filter.municipalities.map((m) => m.toLowerCase()));

  const features = fc.features.filter((f) => {
    const p = f.properties || {};

    // Support both single values and comma-separated multi-province/region lists (e.g. KBAs)
    const rawProvs = String(p.provincesList || p.province || "")
      .split(/[,;/]+/)
      .map((x) => normalizeProvinceName(x))
      .filter(Boolean);
    const rawRegs = String(p.regionsList || p.region || "")
      .split(/[,;/]+/)
      .map((x) => inferRegion(x, rawProvs[0] || ""))
      .filter(Boolean);
    if (rawRegs.length === 0 && rawProvs[0]) {
      rawRegs.push(inferRegion("", rawProvs[0]));
    }
    const isl = inferIslandGroup(String(p.islandGroup || p.grid || ""), rawRegs[0] || "");
    const rawMunis = String(p.municipalitiesList || p.municipality || "")
      .split(/[,;/]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);

    if (hasIsland && !islandSet.has(isl)) return false;
    if (hasRegion && !rawRegs.some((r) => regionSet.has(r))) return false;
    if (hasProvince && !rawProvs.some((pr) => provSet.has(pr.toLowerCase()))) return false;
    if (hasMuni && !rawMunis.some((m) => muniSet.has(m))) return false;
    return true;
  });

  return {
    type: "FeatureCollection",
    features,
  };
}

export function filterPowerPlantsByGeo(
  fc: FeatureCollection<Geometry>,
  filter: GeoFilterState
): FeatureCollection<Geometry> {
  return filterFeaturesByGeo(fc, filter, true);
}
