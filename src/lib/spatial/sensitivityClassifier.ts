import * as turf from "@turf/turf";
import type { Feature, Geometry, MultiPolygon, Point, Polygon } from "geojson";
import { classifyProjectStatus } from "@/lib/spatial/geoFilter";
import type { AccessTier, LoadedGeoJsonMap } from "@/lib/types";

export type ProximityStatus = "inside" | "near" | "outside";

export type SensitivityCriticalityTier =
  | "NO-GO"
  | "HIGH-RISK / CONDITIONAL"
  | "MODERATE RISK (BUFFER)"
  | "LOW RISK"
  | "OPERATIONAL — GRANDFATHERED / LEGACY"
  | "OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)"
  | "OPERATIONAL — ECA / KBA COMPLIANCE"
  | "OPERATIONAL — BUFFER MONITORING"
  | "OPERATIONAL — LOW SENSITIVITY";

export interface SensitiveAreaMatch {
  layerId: string;
  layerLabel: string;
  featureName: string;
  relation: "inside" | "near";
  distanceKm: number;
  isStatutoryProtected: boolean; // WDPA / NIPAS / CADT
}

export interface SensitivityAssessment {
  proximity: ProximityStatus;
  proximityLabel: string;
  tier: SensitivityCriticalityTier;
  tierColor: string;
  pathwaySummary: string;
  governanceCaveat?: string;
  matches: SensitiveAreaMatch[];
}

interface OperationalCaseInsight {
  pattern: RegExp;
  tier: SensitivityCriticalityTier;
  pathway: string;
  caveat: string;
}

/**
 * Curated regulatory insights derived from "How 24 Sensitive-Area Power Plants Proceeded in the Philippines".
 */
const OPERATIONAL_CASE_INSIGHTS: OperationalCaseInsight[] = [
  {
    pattern: /\bilijan\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Non-NIPAS marine KBA (Verde Island Passage) governed as a PEISS Environmentally Critical Area (ECA); predates 2006 VIP conservation designation.",
    caveat: "Original CCGT ECC missing from public records; subsequent LNG terminal & gas site works contested.",
  },
  {
    pattern: /\bsanta rita\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Commissioned in 2000 prior to 2006 Verde Island Passage KBA recognition; non-NIPAS marine KBA subject to PEISS ECA screening.",
    caveat: "Original ECC documentation not present in retrieved public records.",
  },
  {
    pattern: /\bmasinloc\b.*\bbess\b/i,
    tier: "OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)",
    pathway: "Zero-emission storage co-located inside existing Masinloc brownfield footprint (ERC COC 17-07-M-00127L & NGCP accredited).",
    caveat: "Specific PAMB resolutions or SAPA agreements not found in retrieved public records.",
  },
  {
    pattern: /\bmasinloc\b/i,
    tier: "OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)",
    pathway: "Legacy 1998–1999 coastal units inside Masinloc-Oyon Bay Marine Reserve (Proc. 231, 1993); Unit 3 (2020) expanded on existing brownfield site with ADB/IFC/ECC filings.",
    caveat: "April 2018 BFAR suspension of coastal reclamation/seawall works over reef impacts; PAMB records missing.",
  },
  {
    pattern: /\bsan roque\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Pre-NIPAS Proclamation No. 2320 (1983) watershed mandate for NPC; fast-tracked 1998 PPA & EIA/EMP approvals.",
    caveat: "Legislative IPRA report documented implementation without indigenous FPIC; major displacement and resettlement disputes.",
  },
  {
    pattern: /\bfdc misamis\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Non-NIPAS Bohol Sea KBA (PEISS ECA); sited inside PD 538 PHIVIDEC Industrial Estate (PIEMO-SEZ) under PIA lease & DENR ECC.",
    caveat: "PIA exclusivity litigated; local residents reported nighttime chimney fumes in 2025 PCIJ coverage.",
  },
  {
    pattern: /\bsteag\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Non-NIPAS Bohol Sea KBA; co-located inside PD 538 PHIVIDEC Industrial Estate Special Economic Zone.",
    caveat: "Original commissioning/ECC records missing from public sources; community nighttime-fume reports.",
  },
  {
    pattern: /\btherma visayas\b/i,
    tier: "OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)",
    pathway: "Sited on Toledo City's industrialized shoreline fronting Tañon Strait Protected Seascape (Proc. 1234 / RA 11038) via MUZ/SAPA/ECC pathway.",
    caveat: "Sharp contestation between corporate coral claims and local fisherfolk/farmer reports of catch decline and coal dust.",
  },
  {
    pattern: /\bpanay energy\b|\bpedc\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Non-NIPAS Iloilo & Guimaras Straits marine KBA (PEISS ECA); urban-industrial La Paz siting approved citing Panay grid deficits.",
    caveat: "Specific DENR-EMB ECC issuance records not found in retrieved public documentation.",
  },
  {
    pattern: /\bangat\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Built 1961–1967 (predates PD 1586, NIPAS 1992, and KBA mapping); Proc. 71/505/391 multipurpose Metro Manila water & power mandate.",
    caveat: "Privatized under EPIRA amid 2012 Supreme Court litigation over Angat Water Protocol safeguards.",
  },
  {
    pattern: /\btiwi\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Proclamation No. 739 (1970) dedicated 17,661 ha for geothermal exploitation; commissioned 1979 ahead of NIPAS inside non-NIPAS Mt. Malinao KBA.",
    caveat: "Legacy pre-NIPAS geothermal reservation; subsequent steamfield upgrades follow PEISS.",
  },
  {
    pattern: /\bminergy\b.*\bbalingasag\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Non-NIPAS Bohol Sea marine KBA governed under PEISS ECA screening rather than statutory protected-area exclusion.",
    caveat: "Plant-specific ECC, LGU resolutions, and compliance audit records missing from public sources.",
  },
  {
    pattern: /\bbacon[\s-]?manito\b|\bbac[\s-]?man\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Proclamation No. 2036-A (1980) geothermal reservation; 1990s commissioning inside non-NIPAS KBA.",
    caveat: "Later expansion blocks (e.g., Tanawon) underwent formal EIA review.",
  },
  {
    pattern: /\bbinga\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Built in 1960 — predates 1969 watershed reserve, 1992 NIPAS, and 2000 Proc. 268 Upper Agno Resource Reserve.",
    caveat: "2008 IFC CAO complaint by displaced Ibaloi communities resolved via May 2009 MOA (usufruct & revenue benefits).",
  },
  {
    pattern: /\bpantabangan\b|\bmasiway\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Authorized by RA 5499 (1969) & Proc. 561 (1969); constructed 1971–1977 prior to NIPAS, co-managed under NPC–NIA.",
    caveat: "Historical relocation of ~1,300 residents; grandfathered inside WDPA/KBA watershed boundaries.",
  },
  {
    pattern: /\bmount apo\b|\bmt\.?\s*apo\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Formal statutory boundary excision from Mt. Apo Natural Park via Proclamation No. 882 (1996) and RA 9237 (2003) following 1992 conditional ECC.",
    caveat: "Carved out of park despite Philippine Eagle habitat and Obo Manobo/Lumad opposition during 1990s power crisis.",
  },
  {
    pattern: /\bambuklao\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Built 1950–1956 (predates 1969 reserve, 1992 NIPAS, and 2000 Proc. 268); uprated to 105 MW in 2011.",
    caveat: "2008 IFC CAO Ibaloi indigenous displacement complaint addressed via May 2009 MOA.",
  },
  {
    pattern: /\btherma marine\b.*\b2\b|\bpb\s*117\b|\bmobile\s*2\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Commissioned 1993/1994 (pre-KBA); mobile power barge moored in Nasipit port overlapping non-NIPAS Bohol Sea KBA.",
    caveat: "Acquired from PSALM in 2010; mooring/transfer ECC records unavailable in retrieved public sources.",
  },
  {
    pattern: /\bcaparispisan\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Inaugurated Nov 2014 inside non-NIPAS Babuyan Corridor coastal/marine KBA (PEISS ECA regime, no NIPAS prohibition).",
    caveat: "Plant-specific ECC and LGU permitting files not retrieved in public sources.",
  },
  {
    pattern: /\bagus\s*i\b|\bagus\s*1\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Constructed by 1990 under NPC cascade; received Jan 1992 blanket DENR ECC prior to Feb 1992 Proc. 871 Lake Lanao Watershed Reserve.",
    caveat: "Oct 1990 TRO over Lake Lanao community protests lifted after Task Force review; Lake Lanao remains non-ENIPAS reserve.",
  },
  {
    pattern: /\bagus\s*vii\b|\bagus\s*7\b/i,
    tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
    pathway: "Built 1979–1983 (predates NIPAS & KBA mapping); covered under Jan 1992 Agus ECC inside non-NIPAS Bohol Sea KBA.",
    caveat: "Legacy run-of-river cascade facility in Iligan City.",
  },
  {
    pattern: /\bsibulan\b|\btudaya\b/i,
    tier: "OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)",
    pathway: "Run-of-river RE permissible inside Mt. Apo Natural Park non-SPZ zones under RA 9237 & E-NIPAS MUZ; Bagobo-Tagabawa FPIC signed Feb 2011.",
    caveat: "Specific PAMB resolution, SAPA, and ECC serial numbers not present in retrieved public records.",
  },
  {
    pattern: /\bnabas\b/i,
    tier: "OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)",
    pathway: "E-NIPAS (RA 11038) Multiple-Use Zone RE pathway inside Northwest Panay Peninsula Natural Park: ECC, PAMB Res. 2014-3, and Feb 2023 DENR SAPA.",
    caveat: "Aug–Sep 2023 LGU Malay & coalition petitions citing Napaan/Nabaoy watershed siltation runoff during Phase 2 construction.",
  },
  {
    pattern: /\bkiwalan\b/i,
    tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
    pathway: "Non-NIPAS Bohol Sea marine KBA governed by PEISS ECA impact-assessment screening.",
    caveat: "Plant-specific corporate, commissioning, and ECC documentation missing from public records.",
  },
];

const SENSITIVE_LAYERS_CONFIG: {
  id: string;
  label: string;
  isStatutoryProtected: boolean;
  isAncestral?: boolean;
}[] = [
  { id: "eco_wdpa_polygons", label: "WDPA Protected Area", isStatutoryProtected: true },
  { id: "eco_nipas", label: "E-NIPAS Protected Area (Sim)", isStatutoryProtected: true },
  { id: "ten_cadt", label: "Ancestral Domain (CADT/CALT) (Sim)", isStatutoryProtected: true, isAncestral: true },
  { id: "eco_kba", label: "Key Biodiversity Area (KBA)", isStatutoryProtected: false },
  { id: "eco_mpa", label: "Marine Protected Area (MPA) (Sim)", isStatutoryProtected: false },
  { id: "eco_shoreline", label: "Shoreline / Mangrove Buffer (Sim)", isStatutoryProtected: false },
  { id: "ten_municipal_waters", label: "15-km Municipal Fishing Waters (Sim)", isStatutoryProtected: false },
  { id: "ten_prime_agri", label: "Prime Agricultural Land (SAFDZ) (Sim)", isStatutoryProtected: false },
];

const NEAR_THRESHOLD_KM = 5.0;
const BBOX_PAD_DEG = 0.06; // ~6.5 km fast pre-filter

function minDistanceToPolygonKm(pt: Feature<Point>, poly: Feature<Polygon | MultiPolygon>): number {
  try {
    const line = turf.polygonToLine(poly);
    if (line.type === "Feature") {
      if (line.geometry.type === "LineString") {
        return turf.pointToLineDistance(pt, line as Feature<import("geojson").LineString>, {
          units: "kilometers",
        });
      }
      if (line.geometry.type === "MultiLineString") {
        let min = Infinity;
        for (const coords of line.geometry.coordinates) {
          const d = turf.pointToLineDistance(pt, turf.lineString(coords), { units: "kilometers" });
          if (d < min) min = d;
        }
        return min;
      }
    } else if (line.type === "FeatureCollection") {
      let min = Infinity;
      for (const f of line.features) {
        if (f.geometry.type === "LineString") {
          const d = turf.pointToLineDistance(pt, f as Feature<import("geojson").LineString>, {
            units: "kilometers",
          });
          if (d < min) min = d;
        } else if (f.geometry.type === "MultiLineString") {
          for (const coords of f.geometry.coordinates) {
            const d = turf.pointToLineDistance(pt, turf.lineString(coords), { units: "kilometers" });
            if (d < min) min = d;
          }
        }
      }
      return min;
    }
  } catch {
    // ignore degenerate geometry
  }
  return Infinity;
}

export function classifyFeatureSensitivity(params: {
  coordinates: [number, number];
  name: string;
  rawStatus: string;
  fuelType: string;
  cod?: string;
  loadedLayers: LoadedGeoJsonMap;
  tier: AccessTier;
}): SensitivityAssessment {
  const { coordinates, name, rawStatus, fuelType, cod, loadedLayers, tier } = params;
  const pt = turf.point(coordinates);
  const [lng, lat] = coordinates;

  const matches: SensitiveAreaMatch[] = [];

  for (const cfg of SENSITIVE_LAYERS_CONFIG) {
    const fc = loadedLayers[cfg.id];
    if (!fc?.features?.length) continue;

    for (const feat of fc.features) {
      if (!feat.geometry) continue;
      if (feat.geometry.type !== "Polygon" && feat.geometry.type !== "MultiPolygon") continue;

      const poly = feat as Feature<Polygon | MultiPolygon>;
      const bbox = turf.bbox(poly);
      // Fast bbox rejection
      if (
        lng < bbox[0] - BBOX_PAD_DEG ||
        lng > bbox[2] + BBOX_PAD_DEG ||
        lat < bbox[1] - BBOX_PAD_DEG ||
        lat > bbox[3] + BBOX_PAD_DEG
      ) {
        continue;
      }

      let isInside = false;
      try {
        isInside = turf.booleanPointInPolygon(pt, poly);
      } catch {
        isInside = false;
      }

      let distKm = 0;
      if (!isInside) {
        distKm = minDistanceToPolygonKm(pt, poly);
        if (distKm > NEAR_THRESHOLD_KM) continue;
      }

      const masked = Boolean(
        (cfg.isAncestral || feat.properties?.customaryTerritory) &&
        tier !== "tier3_regulator" &&
        tier !== "admin"
      );

      matches.push({
        layerId: cfg.id,
        layerLabel: cfg.label,
        featureName: masked
          ? "Customary / Ancestral Sensitivity Zone (1km Community Shield)"
          : String(feat.properties?.name || cfg.label),
        relation: isInside ? "inside" : "near",
        distanceKm: isInside ? 0 : Number(distKm.toFixed(1)),
        isStatutoryProtected: cfg.isStatutoryProtected,
      });
    }
  }

  // Sort: inside first, then statutory protected first, then closest distance
  matches.sort((a, b) => {
    if (a.relation !== b.relation) return a.relation === "inside" ? -1 : 1;
    if (a.isStatutoryProtected !== b.isStatutoryProtected) return a.isStatutoryProtected ? -1 : 1;
    return a.distanceKm - b.distanceKm;
  });

  const insideMatches = matches.filter((m) => m.relation === "inside");
  const nearMatches = matches.filter((m) => m.relation === "near");

  const proximity: ProximityStatus =
    insideMatches.length > 0 ? "inside" : nearMatches.length > 0 ? "near" : "outside";

  const proximityLabel =
    proximity === "inside"
      ? "INSIDE SENSITIVE AREA"
      : proximity === "near"
      ? `NEAR SENSITIVE AREA (${nearMatches[0].distanceKm} km)`
      : "OUTSIDE SENSITIVE AREAS";

  const isOperational = classifyProjectStatus(rawStatus) === "operational";
  const isRenewable = /solar|wind|hydro|geothermal|biomass|bess/i.test(fuelType);
  const insideStatutory = insideMatches.some((m) => m.isStatutoryProtected);
  const insideKbaOrMarine = insideMatches.some((m) =>
    ["eco_kba", "eco_mpa", "eco_shoreline", "ten_municipal_waters"].includes(m.layerId)
  );
  const nearStatutory = nearMatches.some((m) => m.isStatutoryProtected);

  // 1. Operational Power Plants — Reclassify using insights from Sensitive Area Power Plant Approvals
  if (isOperational) {
    if (proximity === "outside") {
      return {
        proximity,
        proximityLabel,
        tier: "OPERATIONAL — LOW SENSITIVITY",
        tierColor: "#059669",
        pathwaySummary: "Outside loaded WDPA protected areas, 315 KBAs, MPAs, ancestral domains, and 5 km buffers.",
        matches: [],
      };
    }

    // Check curated 24-plant documented approval insights first
    const known = OPERATIONAL_CASE_INSIGHTS.find((c) => c.pattern.test(name));
    if (known) {
      const color =
        known.tier === "OPERATIONAL — GRANDFATHERED / LEGACY"
          ? "#4F46E5"
          : known.tier === "OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)"
          ? "#006D77"
          : "#D97706";
      return {
        proximity,
        proximityLabel,
        tier: known.tier,
        tierColor: color,
        pathwaySummary: known.pathway,
        governanceCaveat: known.caveat,
        matches: matches.slice(0, 6),
      };
    }

    // General operational reclassification rules derived from the study
    const codYearMatch = String(cod || "").match(/\b(19[5-9]\d)\b/);
    const isPreNipas = codYearMatch ? Number(codYearMatch[1]) <= 1992 : false;

    if (insideStatutory) {
      if (isPreNipas) {
        return {
          proximity,
          proximityLabel,
          tier: "OPERATIONAL — GRANDFATHERED / LEGACY",
          tierColor: "#4F46E5",
          pathwaySummary:
            "Operational facility predating NIPAS (1992); grandfathered under prior state authorization or watershed proclamation.",
          governanceCaveat:
            "Verify ongoing ECC compliance, watershed/EMP obligations, and host community/IP benefit-sharing.",
          matches: matches.slice(0, 6),
        };
      }
      return {
        proximity,
        proximityLabel,
        tier: "OPERATIONAL — PERMITTED (MUZ / BROWNFIELD)",
        tierColor: "#006D77",
        pathwaySummary: isRenewable
          ? "Operational renewable facility inside a legislated protected area — permissible under E-NIPAS (RA 11038) Multiple-Use Zone rules via PAMB clearance, SAPA, and ECC."
          : "Operational thermal/conventional facility inside a legislated protected boundary — typically reliant on pre-existing brownfield footprint, industrial enclave, or shoreline MUZ permitting.",
        governanceCaveat:
          "Confirm public availability of PAMB resolution, DENR SAPA, ECC conditions, and active MMT environmental monitoring.",
        matches: matches.slice(0, 6),
      };
    }

    if (insideKbaOrMarine || insideMatches.length > 0) {
      return {
        proximity,
        proximityLabel,
        tier: "OPERATIONAL — ECA / KBA COMPLIANCE",
        tierColor: "#D97706",
        pathwaySummary:
          "Sited inside a non-NIPAS Key Biodiversity Area (ECA under PEISS) or coastal/fishery commons — governed by mandatory EIA/EMP/ECC screening rather than statutory protected-area prohibition.",
        governanceCaveat:
          "Multilateral lenders treat KBAs as Critical Habitat; verify ongoing water-quality, biodiversity, and fisherfolk safeguards.",
        matches: matches.slice(0, 6),
      };
    }

    return {
      proximity,
      proximityLabel,
      tier: "OPERATIONAL — BUFFER MONITORING",
      tierColor: "#0284C7",
      pathwaySummary:
        "Operational facility located within 5 km of a sensitive protected area, KBA, or customary boundary. Subject to buffer-zone EMP and MMT monitoring.",
      matches: matches.slice(0, 6),
    };
  }

  // 2. Pipeline / Proposed / Pre-Development / Development / Committed Projects
  if (insideStatutory) {
    return {
      proximity,
      proximityLabel,
      tier: "NO-GO",
      tierColor: "#DC2626",
      pathwaySummary:
        "Proposed project sits inside a legislated WDPA/E-NIPAS Protected Area or Ancestral Domain (CADT/CALT). Strict Protection Zones are statutory NO-GO; any MUZ renewable siting requires PAMB clearance, SAPA, ECC, and NCIP Living Consent.",
      matches: matches.slice(0, 6),
    };
  }

  if (insideKbaOrMarine || nearStatutory) {
    return {
      proximity,
      proximityLabel,
      tier: "HIGH-RISK / CONDITIONAL",
      tierColor: "#EA580C",
      pathwaySummary: insideKbaOrMarine
        ? "Inside a non-NIPAS KBA (PEISS ECA), MPA, 15-km municipal waters, or shoreline buffer. Not an automatic statutory ban, but requires full EIA, ECC (no CNC), biodiversity/fishery safeguards, and FARMC/LGU consultation."
        : "Within 5 km of a legislated WDPA/E-NIPAS Protected Area or Ancestral Domain. Conduct upstream buffer-zone screening and early PAMB/NCIP engagement before committing capital.",
      matches: matches.slice(0, 6),
    };
  }

  if (proximity === "near" || insideMatches.length > 0) {
    return {
      proximity,
      proximityLabel,
      tier: "MODERATE RISK (BUFFER)",
      tierColor: "#D97706",
      pathwaySummary:
        "Near (< 5 km) a KBA/MPA/shoreline buffer or inside prime agricultural land (SAFDZ). Verify DA land-reclassification rules, LGU CLUP zoning, and hydrological/ecological buffer impacts.",
      matches: matches.slice(0, 6),
    };
  }

  return {
    proximity: "outside",
    proximityLabel,
    tier: "LOW RISK",
    tierColor: "#059669",
    pathwaySummary:
      "Outside all loaded protected areas, 315 KBAs, MPAs, ancestral domains, and 5 km sensitivity buffers. Proceed with standard LGU CLUP verification and early community consultation.",
    matches: [],
  };
}
