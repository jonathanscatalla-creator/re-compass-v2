"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import * as turf from "@turf/turf";
import { useTheme } from "next-themes";
import {
  Pentagon,
  MapPin,
  Trash2,
  Check,
  ShieldAlert,
  Loader2,
  Satellite,
  Map as MapIcon,
  Ticket,
} from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import { LayerDrawer } from "@/components/horizon/LayerDrawer";
import { ScreeningPanel } from "@/components/horizon/ScreeningPanel";
import { HorizonChatBar } from "@/components/horizon/HorizonChatBar";
import { FeatureInfoCard, type FeatureInfoTag, type SelectedMapFeature } from "@/components/horizon/FeatureInfoCard";
import { RevisionHistoryModal } from "@/components/horizon/RevisionHistoryModal";
import { ReportIssueModal } from "@/components/horizon/ReportIssueModal";
import { applyCommunityShield } from "@/lib/spatial/communityShield";
import { runSpatialScreening } from "@/lib/spatial/screening";
import { classifyFeatureSensitivity } from "@/lib/spatial/sensitivityClassifier";
import { runHorizonPlantQuery, type HorizonQueryResult } from "@/lib/spatial/horizonQuery";
import {
  resetScreeningOnClear,
  resetScreeningOnLayerSwitch,
} from "@/lib/spatial/workspaceState";
import {
  buildGeoHierarchyFromPowerPlants,
  filterByProjectStatus,
  filterByTechnology,
  filterFeaturesByGeo,
  filterPowerPlantsByGeo,
  ISLAND_GROUP_BOUNDS,
  type GeoFilterState,
  type IslandGroup,
} from "@/lib/spatial/geoFilter";
import type {
  LayerCategoryId,
  LayerManifest,
  LayerRuntimeState,
  LoadedGeoJsonMap,
  PilotCorridor,
  ScreeningResult,
} from "@/lib/types";
import type { FeatureCollection, Geometry, Point, Polygon } from "geojson";

type DrawMode = "none" | "polygon" | "point";
type BasemapMode = "standard" | "satellite";

function buildOsmStyle(isDark: boolean, initialBasemap: BasemapMode): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: "raster",
        tiles: isDark
          ? [
              "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
              "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
              "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
            ]
          : ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: isDark
          ? "© OpenStreetMap contributors, © CARTO"
          : "© OpenStreetMap contributors",
      },
      satellite: {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        attribution: "Satellite Imagery © Esri, Maxar, Earthstar Geographics • OSM Overlay",
      },
    },
    layers: [
      {
        id: "osm-basemap",
        type: "raster",
        source: "osm",
        layout: { visibility: initialBasemap === "standard" ? "visible" : "none" },
        minzoom: 0,
        maxzoom: 19,
      },
      {
        id: "satellite-basemap",
        type: "raster",
        source: "satellite",
        layout: { visibility: initialBasemap === "satellite" ? "visible" : "none" },
        minzoom: 0,
        maxzoom: 19,
      },
    ],
  };
}

export function HorizonWorkspace() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const {
    user,
    adminToken,
    tierToken,
    getAuthHeaders,
    dataVersion,
    openDossierInNotebook,
    sendScreeningToNotebook,
    activeScreening,
    setActiveScreening,
    horizonGeoFilter: geoFilter,
    setHorizonGeoFilter: setGeoFilter,
    horizonSelectedStatuses: selectedStatuses,
    setHorizonSelectedStatuses: setSelectedStatuses,
    horizonSelectedTechnologies: selectedTechnologies,
    setHorizonSelectedTechnologies: setSelectedTechnologies,
    horizonLayerStates: layerStates,
    setHorizonLayerStates: setLayerStates,
  } = useAppState();
  const tier = user?.tier || "tier1_public";

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const [manifest, setManifest] = useState<LayerManifest | null>(null);
  const [loadedLayers, setLoadedLayers] = useState<LoadedGeoJsonMap>({});
  const [loadingData, setLoadingData] = useState(true);
  const [mapReady, setMapReady] = useState(false);

  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [basemapMode, setBasemapMode] = useState<BasemapMode>("standard");
  const [chatQueryResult, setChatQueryResult] = useState<HorizonQueryResult | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<SelectedMapFeature | null>(null);
  const [hoverLabel, setHoverLabel] = useState<{ x: number; y: number; title: string; sub?: string } | null>(null);
  const [auditModalPlantId, setAuditModalPlantId] = useState<string | null>(null);
  const [reportModalState, setReportModalState] = useState<{
    open: boolean;
    feature: SelectedMapFeature | null;
    initialTab: "submit" | "lookup";
  }>({ open: false, feature: null, initialTab: "submit" });

  // Drawing & Screening state
  const [drawMode, setDrawMode] = useState<DrawMode>("none");
  const drawModeRef = useRef<DrawMode>("none");
  const [draftVertices, setDraftVertices] = useState<[number, number][]>([]);
  const draftVerticesRef = useRef<[number, number][]>([]);
  const [screeningResult, setScreeningResult] = useState<ScreeningResult | null>(null);
  const [screeningLoading, setScreeningLoading] = useState(false);

  const executeSpatialScreeningRef = useRef<(geom: Polygon | Point) => void>(() => {});

  useEffect(() => {
    drawModeRef.current = drawMode;
  }, [drawMode]);

  useEffect(() => {
    draftVerticesRef.current = draftVertices;
  }, [draftVertices]);

  // 1. Load manifest + all GeoJSON layers (Zero layers rendered until user toggles them)
  useEffect(() => {
    let active = true;
    const headers = getAuthHeaders();
    async function loadAll() {
      try {
        const res = await fetch("/data/layers/manifest.json");
        const m = (await res.json()) as LayerManifest;
        if (!active) return;
        setManifest(m);

        const allLayers = m.categories.flatMap((c) => c.layers);
        setLayerStates((prev) => {
          const next: Record<string, LayerRuntimeState> = { ...prev };
          for (const l of allLayers) {
            if (!next[l.id]) {
              // Clean Basemap Launch: zero pre-rendered layers
              next[l.id] = { visible: false, opacity: l.fillOpacity };
            }
          }
          return next;
        });

        const entries = await Promise.all(
          allLayers.map(async (l) => {
            try {
              // Wire power_plants and all spatial layers to SQLite-backed & tier-enforced API routes
              const url = l.powerPlantLayer
                ? "/api/plants"
                : `/api/layers/${encodeURIComponent(l.id)}`;
              const r = await fetch(url, { headers });
              if (!r.ok) return [l.id, { type: "FeatureCollection", features: [] }] as const;
              const fc = (await r.json()) as FeatureCollection<Geometry>;
              return [l.id, fc] as const;
            } catch {
              return [l.id, { type: "FeatureCollection", features: [] }] as const;
            }
          })
        );
        if (!active) return;
        setLoadedLayers(Object.fromEntries(entries));
      } finally {
        if (active) setLoadingData(false);
      }
    }
    loadAll();
    return () => {
      active = false;
    };
  }, [dataVersion, tier, adminToken, tierToken, getAuthHeaders, setLayerStates]);

  // Derive 4-level Philippine geographic hierarchy from BOTH power plants and DOE Awarded RE contracts
  const powerPlantsRaw = loadedLayers["tech_power_plants"];
  const doeReRaw = loadedLayers["tech_doe_awarded_re"];
  const geoHierarchy = useMemo(
    () => buildGeoHierarchyFromPowerPlants(powerPlantsRaw, doeReRaw),
    [powerPlantsRaw, doeReRaw]
  );

  const allEnergyFacilitiesRaw = useMemo<FeatureCollection<Geometry>>(() => {
    const plantFeats = (powerPlantsRaw?.features || []).map((f) => ({
      ...f,
      properties: { ...(f.properties || {}), _dataset: "plant" },
    }));
    const doeFeats = (doeReRaw?.features || []).map((f) => ({
      ...f,
      properties: { ...(f.properties || {}), _dataset: "doe_re" },
    }));
    return {
      type: "FeatureCollection",
      features: [...plantFeats, ...doeFeats],
    };
  }, [powerPlantsRaw, doeReRaw]);

  const filteredPowerPlants = useMemo(() => {
    if (chatQueryResult) {
      return {
        type: "FeatureCollection" as const,
        features: chatQueryResult.matchedFeatures.features.filter(
          (f) => f.properties?._dataset !== "doe_re"
        ),
      };
    }
    if (!powerPlantsRaw) return { type: "FeatureCollection" as const, features: [] };
    const geoMatched = filterPowerPlantsByGeo(powerPlantsRaw, geoFilter);
    const statusMatched = filterByProjectStatus(geoMatched, selectedStatuses);
    return filterByTechnology(statusMatched, selectedTechnologies);
  }, [powerPlantsRaw, geoFilter, selectedStatuses, selectedTechnologies, chatQueryResult]);

  const filteredDoeRe = useMemo(() => {
    if (chatQueryResult) {
      return {
        type: "FeatureCollection" as const,
        features: chatQueryResult.matchedFeatures.features.filter(
          (f) => f.properties?._dataset === "doe_re"
        ),
      };
    }
    if (!doeReRaw) return { type: "FeatureCollection" as const, features: [] };
    const geoMatched = filterFeaturesByGeo(doeReRaw, geoFilter, true);
    const statusMatched = filterByProjectStatus(geoMatched, selectedStatuses);
    return filterByTechnology(statusMatched, selectedTechnologies);
  }, [doeReRaw, geoFilter, selectedStatuses, selectedTechnologies, chatQueryResult]);

  const matchingPlantStats = useMemo(() => {
    let mw = 0;
    for (const f of filteredPowerPlants.features) {
      const val = Number(f.properties?.installedMw || 0);
      if (Number.isFinite(val)) mw += val;
    }
    return { count: filteredPowerPlants.features.length, mw };
  }, [filteredPowerPlants]);

  const matchingDoeReStats = useMemo(() => {
    let mw = 0;
    for (const f of filteredDoeRe.features) {
      const inst = Number(f.properties?.installedMw || 0);
      const pot = Number(f.properties?.potentialMw || 0);
      const val = Number.isFinite(inst) && inst > 0 ? inst : Number.isFinite(pot) ? pot : 0;
      mw += val;
    }
    return { count: filteredDoeRe.features.length, mw };
  }, [filteredDoeRe]);

  // 2. Initialize MapLibre GL JS with OpenStreetMap basemap & greedy scroll-to-zoom
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: buildOsmStyle(isDark, basemapMode),
      center: [122.4, 12.2],
      zoom: 5.5,
      scrollZoom: true, // Greedy scroll-to-zoom (no Ctrl+scroll gate)
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-left");

    map.on("load", () => {
      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      setMapReady(false);
      map.remove();
      mapRef.current = null;
    };
    // Re-init basemap style cleanly on theme switch
  }, [isDark]);

  // 2b. Instant toggle between OSM Standard and Satellite imagery without resetting camera/layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer("osm-basemap")) {
      map.setLayoutProperty(
        "osm-basemap",
        "visibility",
        basemapMode === "standard" ? "visible" : "none"
      );
    }
    if (map.getLayer("satellite-basemap")) {
      map.setLayoutProperty(
        "satellite-basemap",
        "visibility",
        basemapMode === "satellite" ? "visible" : "none"
      );
    }
  }, [basemapMode, mapReady]);

  // 3. Sync GeoJSON layers, Community Shield masking, labels, and opacity onto MapLibre
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !manifest) return;

    const allLayers = manifest.categories.flatMap((c) => c.layers);

    for (const layer of allLayers) {
      const stateKey = layer.mergedIntoLayerId || layer.id;
      const state = layerStates[stateKey] || { visible: false, opacity: layer.fillOpacity };
      const rawFc = loadedLayers[layer.id];
      if (!rawFc) continue;

      let displayFc: FeatureCollection<Geometry> = rawFc;
      if (layer.powerPlantLayer) {
        displayFc = filteredPowerPlants;
      } else if (layer.id === "tech_doe_awarded_re") {
        displayFc = filteredDoeRe;
      } else if (layer.geoFilterable) {
        const geoMatched = filterFeaturesByGeo(rawFc, geoFilter, false);
        // Community Shield: generalize Indigenous / community-governed WDPA sites (ICCAs) on Tier 1 & 2
        const customary = geoMatched.features.filter((f) => f.properties?.customaryTerritory);
        if (customary.length && tier !== "tier3_regulator" && tier !== "admin") {
          const others = geoMatched.features.filter((f) => !f.properties?.customaryTerritory);
          const masked = applyCommunityShield({ type: "FeatureCollection", features: customary }, tier, 1.0);
          displayFc = { type: "FeatureCollection", features: [...others, ...masked.features] };
        } else {
          displayFc = geoMatched;
        }
      } else if (layer.communityShield) {
        displayFc = applyCommunityShield(rawFc, tier, 1.0);
      }

      const sourceId = `src-${layer.id}`;
      const existingSource = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(displayFc);
      } else {
        map.addSource(sourceId, { type: "geojson", data: displayFc });
      }

      const vis = state.visible ? "visible" : "none";

      if (layer.geometryType === "polygon") {
        const fillId = `fill-${layer.id}`;
        const lineId = `line-${layer.id}`;
        if (!map.getLayer(fillId)) {
          map.addLayer({
            id: fillId,
            type: "fill",
            source: sourceId,
            layout: { visibility: vis },
            paint: {
              "fill-color": layer.color,
              "fill-opacity": state.opacity,
            },
          });
        } else {
          map.setLayoutProperty(fillId, "visibility", vis);
          map.setPaintProperty(fillId, "fill-opacity", state.opacity);
        }

        if (!map.getLayer(lineId)) {
          map.addLayer({
            id: lineId,
            type: "line",
            source: sourceId,
            layout: { visibility: vis },
            paint: {
              "line-color": layer.color,
              "line-width": layer.anonymizedProjectLayer ? 2.2 : 1.3,
              "line-opacity": Math.min(1, state.opacity + 0.3),
            },
          });
        } else {
          map.setLayoutProperty(lineId, "visibility", vis);
        }
      } else if (layer.geometryType === "point") {
        const circleId = `circle-${layer.id}`;
        const isBubbleCapacityLayer = Boolean(layer.powerPlantLayer || layer.id === "tech_doe_awarded_re");
        const mwSqrtExpr: maplibregl.ExpressionSpecification = [
          "sqrt",
          [
            "max",
            1,
            ["to-number", ["get", "installedMw"], 0],
            ["to-number", ["get", "potentialMw"], 0],
          ],
        ];
        if (!map.getLayer(circleId)) {
          map.addLayer({
            id: circleId,
            type: "circle",
            source: sourceId,
            layout: { visibility: vis },
            paint: {
              "circle-radius": isBubbleCapacityLayer
                ? [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    5,
                    ["interpolate", ["linear"], mwSqrtExpr, 1, 3.2, 5, 6, 15, 11, 35, 17, 60, 23],
                    9,
                    ["interpolate", ["linear"], mwSqrtExpr, 1, 5.5, 5, 10.5, 15, 19, 35, 30, 60, 42],
                    13,
                    ["interpolate", ["linear"], mwSqrtExpr, 1, 8.5, 5, 16, 15, 28, 35, 44, 60, 60],
                  ]
                : ["interpolate", ["linear"], ["zoom"], 5, 4.5, 10, 7],
              "circle-color":
                isBubbleCapacityLayer
                  ? [
                      "match",
                      ["downcase", ["coalesce", ["get", "fuelType"], "other"]],
                      "solar", "#F59E0B",
                      "wind", "#015193",
                      "hydro", "#0284C7",
                      "geothermal", "#10B981",
                      "biomass", "#65A30D",
                      "biomass (own-use)", "#84CC16",
                      "coal", "#475569",
                      "natural gas", "#8B5CF6",
                      "oil-based", "#DC2626",
                      "oil-based (spug)", "#E11D48",
                      "#0F766E",
                    ]
                  : layer.color,
              "circle-opacity": isBubbleCapacityLayer ? Math.min(0.78, state.opacity * 0.8) : state.opacity,
              "circle-stroke-width": isBubbleCapacityLayer ? 1.5 : 1.4,
              "circle-stroke-color": isDark ? "#1A1A1A" : "#FFFFFF",
            },
          });
        } else {
          map.setLayoutProperty(circleId, "visibility", vis);
          map.setPaintProperty(
            circleId,
            "circle-opacity",
            isBubbleCapacityLayer ? Math.min(0.78, state.opacity * 0.8) : state.opacity
          );
        }
      }

    }
  }, [mapReady, manifest, loadedLayers, layerStates, tier, filteredPowerPlants, filteredDoeRe, geoFilter, isDark]);

  // 4. Sync Draft & Completed Screening Geometry overlay on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const features: FeatureCollection["features"] = [];
    if (draftVertices.length >= 2) {
      features.push({
        type: "Feature",
        properties: { kind: "draft" },
        geometry: {
          type: "LineString",
          coordinates:
            draftVertices.length >= 3
              ? [...draftVertices, draftVertices[0]]
              : draftVertices,
        },
      });
    }
    draftVertices.forEach((v) => {
      features.push({
        type: "Feature",
        properties: { kind: "vertex" },
        geometry: { type: "Point", coordinates: v },
      });
    });

    if (screeningResult) {
      features.push({
        type: "Feature",
        properties: { kind: "screened", verdict: screeningResult.verdict },
        geometry: screeningResult.geometry,
      });
    }

    const fc: FeatureCollection = { type: "FeatureCollection", features };
    const src = map.getSource("src-screening-draw") as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(fc);
    } else {
      map.addSource("src-screening-draw", { type: "geojson", data: fc });
      map.addLayer({
        id: "screening-fill",
        type: "fill",
        source: "src-screening-draw",
        filter: ["==", "$type", "Polygon"],
        paint: {
          "fill-color": "#015193",
          "fill-opacity": 0.25,
        },
      });
      map.addLayer({
        id: "screening-line",
        type: "line",
        source: "src-screening-draw",
        paint: {
          "line-color": "#015193",
          "line-width": 2.5,
          "line-dasharray": [2, 1.5],
        },
      });
      map.addLayer({
        id: "screening-points",
        type: "circle",
        source: "src-screening-draw",
        filter: ["==", "$type", "Point"],
        paint: {
          "circle-radius": 6,
          "circle-color": "#015193",
          "circle-stroke-width": 2,
          "circle-stroke-color": "#FFFFFF",
        },
      });
    }
  }, [mapReady, draftVertices, screeningResult]);

  // 5. Handle Map Clicks (Drawing OR Inspecting Power Plants / Anonymized RE Projects)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !manifest) return;

    const handleClick = (e: maplibregl.MapMouseEvent) => {
      const lngLat: [number, number] = [
        Number(e.lngLat.lng.toFixed(5)),
        Number(e.lngLat.lat.toFixed(5)),
      ];

      // Drawing Mode: Point
      if (drawModeRef.current === "point") {
        const pt: Point = { type: "Point", coordinates: lngLat };
        executeSpatialScreeningRef.current(pt);
        setDrawMode("none");
        setDraftVertices([]);
        return;
      }

      // Drawing Mode: Polygon
      if (drawModeRef.current === "polygon") {
        setDraftVertices((prev) => [...prev, lngLat]);
        return;
      }

      // Normal Inspect Mode: check clicked power plants, DOE Awarded RE contracts, WDPA protected areas, KBAs, or anonymized RE projects
      const interactiveLayers = [
        "circle-tech_doe_awarded_re",
        "circle-tech_power_plants",
        "circle-tech_substations",
        "circle-eco_wdpa_points",
        "fill-eco_wdpa_polygons",
        "fill-eco_kba",
      ].filter((id) => Boolean(map.getLayer(id)));

      if (interactiveLayers.length === 0) return;

      const hits = map.queryRenderedFeatures(e.point, { layers: interactiveLayers });
      if (!hits.length) {
        setSelectedFeature(null);
        return;
      }

      const feat = hits[0];
      const props = feat.properties || {};
      const coords: [number, number] =
        feat.geometry.type === "Point"
          ? [feat.geometry.coordinates[0], feat.geometry.coordinates[1]]
          : lngLat;

      if (feat.layer.id === "circle-tech_doe_awarded_re") {
        const sensitivity = classifyFeatureSensitivity({
          coordinates: coords,
          name: String(props.projectName || props.name || ""),
          rawStatus: String(props.stage || "Development"),
          fuelType: String(props.technology || ""),
          loadedLayers,
          tier,
        });
        const stageStr = String(props.stage || "Development");
        const basisStr = String(props.coordinateBasis || "OSM Centroid");
        const tags: FeatureInfoTag[] = [
          {
            label: stageStr,
            title: `DOE Service Contract Stage: ${stageStr}`,
            explanation: /commercial/i.test(stageStr)
              ? "Project has achieved Commercial Operation under its DOE Renewable Energy Service Contract (RESC) and is actively generating power."
              : /pre-development/i.test(stageStr)
              ? "Early-stage DOE RESC undergoing resource assessment, feasibility, permitting (ECC/LGU/PAMB/FPIC), and upstream site screening prior to financial close."
              : "Active Development stage under a DOE RESC — project is advancing engineering, grid interconnection, and statutory clearances toward construction.",
            tone: /commercial/i.test(stageStr) ? "emerald" : /pre-development/i.test(stageStr) ? "amber" : "teal",
          },
          {
            label: "RA 9513 (RE Act)",
            title: "Renewable Energy Act of 2008 (RA 9513)",
            explanation:
              "Awarded under the DOE Renewable Energy Service Contract framework with fiscal and market incentives (RPS, GEAP, Net Metering, tax holidays), subject to full environmental and social safeguards.",
            tone: "teal",
          },
          {
            label: basisStr.includes("Municipality")
              ? "Indicative Location"
              : basisStr.replace(" (OSM)", ""),
            title: basisStr.includes("Municipality")
              ? "Indicative Location"
              : `Coordinate Resolution: ${basisStr}`,
            explanation: basisStr.includes("Barangay")
              ? "Mapped to the OpenStreetMap geographic centroid of the host barangay referenced in the DOE registry."
              : basisStr.includes("Municipality")
              ? /pre-development/i.test(stageStr)
                ? "This project is in pre-development and DOE's registry does not specify a more precise location yet. The marker is placed at the host municipality/city level as an indicative reference only."
                : "DOE's registry does not specify a more precise site location beyond the host municipality/city. The marker is placed at the municipality/city level as an indicative reference only."
              : "Offshore or multi-LGU contract with no single municipality listed; mapped to the host province centroid.",
            tone: basisStr.includes("Municipality") ? "amber" : "slate",
          },
        ];
        setSelectedFeature({
          kind: "doe_re",
          layerId: "tech_doe_awarded_re",
          layerName: "DOE Awarded RE Service Contracts (2026)",
          featureKey: String(props.projectCode || props.id || props.projectName || ""),
          title: String(props.projectName || props.name || "DOE RE Contract"),
          subtitle: String(props.companyName || props.projectCode || "DOE Awarded RE"),
          badge: String(props.technology || "RE Pipeline"),
          badgeColor: "#015193",
          coordinates: coords,
          sensitivity,
          tags,
          metrics: [
            { label: "Potential Capacity", value: `${props.potentialMw ?? 0} MW` },
            { label: "Installed Capacity", value: `${props.installedMw ?? 0} MW` },
          ],
          details: [
            { label: "Company / Developer", value: String(props.companyName || "—") },
            { label: "Contract Stage", value: stageStr },
            { label: "Island Group", value: String(props.islandGroup || "—") },
            { label: "Region", value: String(props.region || "—") },
            { label: "Province", value: String(props.province || "—") },
            { label: "Municipality / City", value: String(props.municipality || "—") },
            { label: "Barangay", value: props.barangay ? `Brgy. ${props.barangay}` : "" },
            {
              label: "Coordinate Basis",
              value: basisStr.includes("Municipality")
                ? "Indicative Location (Municipality/City)"
                : basisStr,
            },
            { label: "Coordinates", value: `${coords[1].toFixed(4)}°N, ${coords[0].toFixed(4)}°E` },
          ],
          sourceFooter: String(props.sourceLabel || "DOE Awarded RE Registry (2026)"),
          isSimulated: false,
        });
      } else if (feat.layer.id === "circle-tech_power_plants") {
        const sensitivity = classifyFeatureSensitivity({
          coordinates: coords,
          name: String(props.facilityName || props.name || ""),
          rawStatus: String(props.status || "Operational"),
          fuelType: String(props.fuelType || props.technology || ""),
          cod: String(props.cod || ""),
          loadedLayers,
          tier,
        });
        const isOffGrid = /off-grid|spug/i.test(`${props.grid || ""} ${props.sourceSheet || ""}`);
        const isRe = /solar|wind|hydro|geothermal|biomass/i.test(String(props.fuelType || ""));
        const tags: FeatureInfoTag[] = [
          {
            label: isOffGrid ? "Off-Grid / SPUG" : "Main Grid",
            title: isOffGrid ? "Off-Grid / Missionary Electrification (SPUG)" : "Main Grid-Connected Facility",
            explanation: isOffGrid
              ? "Operates in an isolated island or missionary area under NPC-SPUG, New Power Provider (NPP), or RA 11646 Microgrid frameworks subsidized by the Universal Charge for Missionary Electrification (UC-ME)."
              : "Synchronized to the Luzon, Visayas, or Mindanao transmission/distribution grid under EPIRA (RA 9136), ERC Certificate of Compliance, and WESM/PSA dispatch rules.",
            tone: isOffGrid ? "amber" : "teal",
          },
          {
            label: isRe ? "Renewable Energy" : "Conventional Thermal",
            title: isRe ? "Renewable Energy Asset (RA 9513)" : "Conventional / Fossil Thermal Asset",
            explanation: isRe
              ? "Clean energy generation facility eligible for RA 9513 priority dispatch and Renewable Portfolio Standards (RPS) compliance."
              : "Fossil-based power station (coal, natural gas, or oil/diesel). Under E-NIPAS (RA 11038), new non-renewable plants are prohibited inside Natural Parks and Strict Nature Reserves.",
            tone: isRe ? "emerald" : "slate",
          },
          {
            label: String(props.status || "Operational"),
            title: `Facility Status: ${props.status || "Operational"}`,
            explanation:
              "Reflects the facility's current operational or regulatory status in the RE Compass Master Inventory / DOE List of Existing Power Plants (LoEPP).",
            tone: "indigo",
          },
        ];
        setSelectedFeature({
          kind: "power_plant",
          layerId: "tech_power_plants",
          layerName: "Power Plants & DOE RE Service Contracts",
          featureKey: String(props.id || props.plantCode || props.facilityName || ""),
          plantId: props.id ? String(props.id) : undefined,
          currentVersion: props.currentVersion ? Number(props.currentVersion) : 1,
          title: String(props.facilityName || props.name || "Power Plant"),
          subtitle: String(props.parentDeveloper || props.operatingSpv || props.plantCode || "Power Plant"),
          badge: String(props.fuelType || "Power Plant"),
          badgeColor: "#0F766E",
          coordinates: coords,
          sensitivity,
          tags,
          metrics: [
            { label: "Installed Capacity", value: `${props.installedMw ?? "—"} MW` },
            { label: "Dependable Capacity", value: `${props.dependableMw ?? "—"} MW` },
          ],
          details: [
            { label: "Operating SPV / Division", value: String(props.operatingSpv || "") },
            { label: "Parent Developer", value: String(props.parentDeveloper || "") },
            { label: "Status", value: String(props.status || "—") },
            { label: "Grid", value: String(props.grid || "—") },
            { label: "Region", value: String(props.region || "—") },
            { label: "Province", value: String(props.province || "—") },
            { label: "Municipality / City", value: String(props.municipality || "—") },
            { label: "Barangay", value: props.barangay ? `Brgy. ${props.barangay}` : "" },
            { label: "Technology Sub-Type", value: String(props.technology || "—") },
            { label: "Engine / Unit Model", value: String(props.engineModel || "") },
            { label: "Operating Hours / Day", value: String(props.operatingHours || "") },
            { label: "Actual / Target COD", value: String(props.cod || "") },
            { label: "Permitting Framework", value: String(props.permitting || "") },
            { label: "Contract / Off-Taker", value: String(props.marketType || "") },
            { label: "Coordinates", value: `${coords[1].toFixed(4)}°N, ${coords[0].toFixed(4)}°E` },
          ],
          sourceFooter: `Dataset: ${props.sourceDataset || "Inventory"} • Sheet: ${props.sourceSheet || ""} (${props.coordinateSource || "OSM"})`,
          isSimulated: false,
        });
      } else if (feat.layer.id === "fill-eco_wdpa_polygons" || feat.layer.id === "circle-eco_wdpa_points") {
        const iucn = String(props.iucnCat || "Not Reported");
        const tags: FeatureInfoTag[] = [
          {
            label: "E-NIPAS (RA 11038)",
            title: "Legislated Protected Area (E-NIPAS)",
            explanation:
              "Under RA 11038 (E-NIPAS Act) and DAO 2019-05, Strict Protection Zones (SPZs) are categorical NO-GO areas. Renewable energy inside Multiple-Use Zones (MUZs) requires LGU endorsement, PAMB clearance, DENR SAPA, and an ECC.",
            tone: "red",
          },
          {
            label: `IUCN: ${iucn}`,
            title: `IUCN Management Category (${iucn})`,
            explanation:
              "International Union for Conservation of Nature classification indicating conservation strictness—from Ia/Ib (Strict Nature Reserve / Wilderness) and II (National Park) to V/VI (Protected Landscape/Seascape & Sustainable Use).",
            tone: "amber",
          },
          {
            label: String(props.marineType || "Terrestrial"),
            title: `Ecological Realm: ${props.marineType || "Terrestrial"}`,
            explanation:
              "Indicates whether this protected site covers terrestrial, coastal, or marine habitats—determining DENR-BMB, BFAR, and PAMB coordination requirements.",
            tone: "teal",
          },
        ];
        if (props.customaryTerritory || props.maskedByCommunityShield) {
          tags.push({
            label: "Community Shield / ICCA",
            title: "Indigenous / Community-Conserved Area",
            explanation:
              "Governed by Indigenous Peoples or local communities. Exact boundaries are masked to a 1 km grid on Tier 1/2 Public & LGU views; NCIP Living Consent (FPIC) under RA 8371 is strictly required.",
            tone: "indigo",
          });
        }
        setSelectedFeature({
          kind: "wdpa",
          layerId: feat.layer.id === "fill-eco_wdpa_polygons" ? "eco_wdpa_polygons" : "eco_wdpa_points",
          layerName:
            feat.layer.id === "fill-eco_wdpa_polygons"
              ? "WDPA Protected Areas — Polygons (PHL)"
              : "WDPA Protected Areas — Points (PHL)",
          featureKey: String(props.wdpaid || props.name || ""),
          title: String(props.name || "Protected Area"),
          subtitle: String(props.designation || "WDPA Protected Area"),
          badge: `WDPA • ${props.marineType || "Protected"}`,
          badgeColor: "#B91C1C",
          coordinates: coords,
          tags,
          metrics: [
            { label: "IUCN Category", value: iucn },
            { label: "Reported Area", value: `${props.areaKm2 ?? "—"} km²` },
          ],
          details: [
            { label: "WDPA / Site ID", value: props.wdpaid ? String(props.wdpaid) : "" },
            { label: "Site Type", value: String(props.siteType || "") },
            { label: "Realm", value: String(props.marineType || "—") },
            { label: "Island Group", value: String(props.islandGroup || "—") },
            { label: "Region", value: String(props.region || "—") },
            { label: "Province", value: String(props.province || "—") },
            { label: "Status", value: `${props.status || "—"}${props.statusYear ? ` (${props.statusYear})` : ""}` },
            { label: "Governance Type", value: String(props.govType || "") },
            { label: "Management Authority", value: String(props.mangAuth || "") },
          ],
          note: String(props.safeguardGuidance || ""),
          sourceFooter: "UNEP-WCMC / IUCN WDPA_WDOECM Oct 2026 (PHL Shards 0–2)",
          isSimulated: false,
        });
      } else if (feat.layer.id === "fill-eco_kba") {
        const elevStr =
          Number(props.maxElev || 0) > 0 ? `${props.minElev ?? 0} m – ${props.maxElev} m` : "";
        const depthStr =
          Number(props.maxDepth || 0) !== 0 ? `${props.minDepth ?? 0} m – ${props.maxDepth} m` : "";
        const tags: FeatureInfoTag[] = [
          {
            label: "PEISS ECA",
            title: "Environmentally Critical Area (PEISS)",
            explanation:
              "Key Biodiversity Areas are science-based conservation designations classified as ECAs under PD 1586 / DAO 2003-30 / EMB MC 2014-005. They are not automatic statutory bans, but prohibit a CNC and trigger mandatory EIA, EMP, public participation, and an ECC.",
            tone: "amber",
          },
          {
            label: "Critical Habitat",
            title: "Multilateral Lender Critical Habitat Standard",
            explanation:
              "International lenders (IFC, ADB, World Bank) classify KBAs as Critical Habitat, requiring net biodiversity gain / no-net-loss mitigation hierarchies beyond baseline national permitting.",
            tone: "teal",
          },
          {
            label: String(props.kbaStatus || "KBA Site"),
            title: `KBA Recognition Status: ${props.kbaStatus || "KBA"}`,
            explanation:
              "Indicates whether this site is a confirmed or proposed Key Biodiversity Area in the February 2026 national update (315 Philippine KBAs).",
            tone: "slate",
          },
        ];
        setSelectedFeature({
          kind: "wdpa",
          layerId: "eco_kba",
          layerName: "Key Biodiversity Areas — 315 Updated KBAs (Feb 2026)",
          featureKey: String(props.kbaId || props.name || ""),
          title: String(props.name || "Key Biodiversity Area"),
          subtitle: String(props.kbaType || "Key Biodiversity Area"),
          badge: String(props.kbaClass || "KBA"),
          badgeColor: "#D97706",
          coordinates: coords,
          tags,
          metrics: [
            { label: "Area", value: `${props.areaSqkm ?? "—"} km²` },
            { label: "KBA ID", value: props.kbaId ? `#${props.kbaId}` : "—" },
          ],
          details: [
            { label: "KBA Category", value: String(props.kbaCategory || "—") },
            { label: "Global Category", value: String(props.globalCategory || "") },
            { label: "Site Status", value: String(props.kbaStatus || "—") },
            { label: "Island Group", value: String(props.islandGroup || "—") },
            { label: "Region(s)", value: String(props.regionsList || props.region || "—") },
            { label: "Province(s)", value: String(props.provincesList || props.province || "—") },
            { label: "Municipality / City", value: String(props.municipalitiesList || "") },
            { label: "Elevation Range", value: elevStr },
            { label: "Depth Range", value: depthStr },
          ],
          note: String(props.safeguardGuidance || ""),
          sourceFooter: "Philippines Updated KBAs (315 Sites, Feb 2026 v17)",
          isSimulated: false,
        });
      } else {
        setSelectedFeature({
          kind: "substation",
          layerId: "tech_substations",
          layerName: "Grid Substations & Interconnects (Sim)",
          featureKey: String(props.name || ""),
          title: String(props.name || "Grid Substation"),
          subtitle: "Grid Interconnect Node (Simulated)",
          badge: "Substation",
          badgeColor: "#D97706",
          coordinates: coords,
          tags: [
            {
              label: "Grid Interconnect",
              title: "Transmission / Island Grid Tie-In",
              explanation:
                "Illustrative NGCP or local utility interconnection point used to demonstrate transmission proximity screening.",
              tone: "amber",
            },
          ],
          metrics: [{ label: "Voltage Level", value: String(props.voltage || "HV") }],
          details: [],
          isSimulated: true,
        });
      }
    };

    const handleMouseMove = (e: maplibregl.MapMouseEvent) => {
      if (drawModeRef.current !== "none") {
        setHoverLabel(null);
        return;
      }
      const hoverLayers = [
        "circle-tech_doe_awarded_re",
        "circle-tech_power_plants",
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
      ].filter((id) => Boolean(map.getLayer(id)));

      if (!hoverLayers.length) {
        map.getCanvas().style.cursor = "";
        setHoverLabel(null);
        return;
      }

      const hits = map.queryRenderedFeatures(e.point, { layers: hoverLayers });
      if (!hits.length) {
        map.getCanvas().style.cursor = "";
        setHoverLabel(null);
        return;
      }

      map.getCanvas().style.cursor = "pointer";
      const f = hits[0];
      const p = f.properties || {};
      const title = String(p.facilityName || p.projectName || p.name || "Site");
      let sub = "";
      if (f.layer.id === "circle-tech_power_plants") {
        sub = `${p.fuelType || ""} • ${p.installedMw ?? "—"} MW • ${p.status || ""}`;
      } else if (f.layer.id === "circle-tech_doe_awarded_re") {
        const mw = Math.max(Number(p.installedMw || 0), Number(p.potentialMw || 0));
        sub = `${p.technology || ""} • ${mw} MW • ${p.stage || ""}`;
      } else if (f.layer.id === "fill-eco_kba") {
        sub = `${p.kbaType || "KBA"} • ${p.areaSqkm ?? "—"} km²`;
      } else if (f.layer.id === "fill-eco_wdpa_polygons" || f.layer.id === "circle-eco_wdpa_points") {
        sub = `${p.designation || "WDPA"} • ${p.marineType || ""}`;
      }
      setHoverLabel({ x: e.point.x, y: e.point.y, title, sub });
    };

    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = "";
      setHoverLabel(null);
    };

    map.on("click", handleClick);
    map.on("mousemove", handleMouseMove);
    map.getCanvas().addEventListener("mouseleave", handleMouseLeave);
    return () => {
      map.off("click", handleClick);
      map.off("mousemove", handleMouseMove);
      map.getCanvas().removeEventListener("mouseleave", handleMouseLeave);
    };
  }, [mapReady, manifest, loadedLayers, tier, openDossierInNotebook]);

  // Helper: auto-enable unified Power Plants & DOE RE layer when user activates filters while map is blank
  const ensureEnergyLayersVisible = (onlyEnergy = false) => {
    setLayerStates((prev) => {
      const hasVisibleEnergy = Boolean(prev["tech_power_plants"]?.visible);
      const hasVisibleEco =
        prev["eco_wdpa_polygons"]?.visible ||
        prev["eco_wdpa_points"]?.visible ||
        prev["eco_kba"]?.visible;

      if (onlyEnergy ? hasVisibleEnergy : hasVisibleEnergy || hasVisibleEco) {
        return prev;
      }

      return {
        ...prev,
        tech_power_plants: {
          visible: true,
          opacity: prev["tech_power_plants"]?.opacity ?? 0.9,
        },
      };
    });
  };

  // 6. Fly/Fit map when Multi-Select Nested Geographic Filter changes
  const handleGeoFilterChange = (next: GeoFilterState) => {
    setChatQueryResult(null);
    setGeoFilter(next);
    const map = mapRef.current;
    if (!map) return;

    const hasAny =
      next.islandGroups.length > 0 ||
      next.regions.length > 0 ||
      next.provinces.length > 0 ||
      next.municipalities.length > 0;

    if (hasAny) {
      ensureEnergyLayersVisible(false);
    }

    if (!hasAny) {
      map.flyTo({ center: [122.4, 12.2], zoom: 5.5, duration: 900 });
      return;
    }

    if (allEnergyFacilitiesRaw.features.length > 0) {
      const matched = filterPowerPlantsByGeo(allEnergyFacilitiesRaw, next);
      if (matched.features.length > 0) {
        const bbox = turf.bbox(matched) as [number, number, number, number];
        if (matched.features.length === 1 && matched.features[0].geometry.type === "Point") {
          const [lng, lat] = matched.features[0].geometry.coordinates;
          map.flyTo({ center: [lng, lat], zoom: 11.5, duration: 900 });
        } else {
          map.fitBounds(
            [
              [bbox[0], bbox[1]],
              [bbox[2], bbox[3]],
            ],
            { padding: 70, maxZoom: 11.5, duration: 900 }
          );
        }
        return;
      }
    }

    if (next.islandGroups.length === 1) {
      const fallback = ISLAND_GROUP_BOUNDS[next.islandGroups[0] as IslandGroup];
      if (fallback) {
        map.flyTo({ center: fallback.center, zoom: fallback.zoom, duration: 900 });
      }
    }
  };

  const handleToggleLayer = (layerId: string) => {
    setLayerStates((prev) => ({
      ...prev,
      [layerId]: {
        visible: !prev[layerId]?.visible,
        opacity: prev[layerId]?.opacity ?? 0.4,
      },
    }));
    const nextUi = resetScreeningOnLayerSwitch({
      drawMode,
      draftVertices,
      screeningResult,
    });
    setDrawMode(nextUi.drawMode);
    setDraftVertices(nextUi.draftVertices);
    setScreeningResult(nextUi.screeningResult);
  };

  const handleToggleCategory = (categoryId: LayerCategoryId) => {
    if (!manifest) return;
    const cat = manifest.categories.find((c) => c.id === categoryId);
    if (!cat) return;
    const visibleLayers = cat.layers.filter(
      (l) => !l.hiddenInLayerDrawer && !l.mergedIntoLayerId
    );
    const allChecked = visibleLayers.every((l) => layerStates[l.id]?.visible);
    setLayerStates((prev) => {
      const next = { ...prev };
      for (const l of visibleLayers) {
        next[l.id] = {
          visible: !allChecked,
          opacity: prev[l.id]?.opacity ?? l.fillOpacity,
        };
      }
      return next;
    });
    const nextUi = resetScreeningOnLayerSwitch({
      drawMode,
      draftVertices,
      screeningResult,
    });
    setDrawMode(nextUi.drawMode);
    setDraftVertices(nextUi.draftVertices);
    setScreeningResult(nextUi.screeningResult);
  };

  const handleOpacityChange = (layerId: string, opacity: number) => {
    setLayerStates((prev) => ({
      ...prev,
      [layerId]: { visible: prev[layerId]?.visible ?? true, opacity },
    }));
  };

  const handleSelectCorridor = (corridor: PilotCorridor) => {
    mapRef.current?.flyTo({
      center: corridor.center,
      zoom: corridor.zoom,
      duration: 1100,
    });
  };

  const executeSpatialScreening = async (geometry: Polygon | Point) => {
    if (!manifest) return;
    setScreeningLoading(true);
    try {
      const res = await fetch("/api/spatial/screen", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ geometry }),
      });
      if (res.ok) {
        const data = (await res.json()) as { result?: ScreeningResult };
        if (data.result) {
          setScreeningResult(data.result);
          return;
        }
      }
    } catch {
      // Fall back to local Turf.js screening on transient network error
    } finally {
      setScreeningLoading(false);
    }
    const localRes = runSpatialScreening(geometry, manifest, loadedLayers, tier);
    setScreeningResult(localRes);
  };

  executeSpatialScreeningRef.current = (geom: Polygon | Point) => {
    void executeSpatialScreening(geom);
  };

  const handleFinishPolygon = () => {
    if (!manifest || draftVertices.length < 3) return;
    const closedRing = [...draftVertices, draftVertices[0]];
    const poly: Polygon = { type: "Polygon", coordinates: [closedRing] };
    void executeSpatialScreening(poly);
    setDrawMode("none");
    setDraftVertices([]);
  };

  const handleClearDrawing = () => {
    const { nextUi, shouldClearNotebookScreening } = resetScreeningOnClear(
      screeningResult,
      activeScreening
    );
    setDrawMode(nextUi.drawMode);
    setDraftVertices(nextUi.draftVertices);
    setScreeningResult(nextUi.screeningResult);
    if (shouldClearNotebookScreening) {
      setActiveScreening(null);
    }
  };

  const handleHorizonChatQuery = (query: string) => {
    const res = runHorizonPlantQuery(query, allEnergyFacilitiesRaw);
    setChatQueryResult(res);

    // Ensure unified power plants & DOE RE contracts layer is visible so matching facilities are immediately shown
    setLayerStates((prev) => ({
      ...prev,
      tech_power_plants: {
        visible: true,
        opacity: prev["tech_power_plants"]?.opacity ?? 0.9,
      },
    }));

    const map = mapRef.current;
    if (!map) return;

    if (res.matchedFeatures.features.length > 0) {
      const bbox = turf.bbox(res.matchedFeatures) as [number, number, number, number];
      if (
        res.matchedFeatures.features.length === 1 &&
        res.matchedFeatures.features[0].geometry.type === "Point"
      ) {
        const [lng, lat] = res.matchedFeatures.features[0].geometry.coordinates;
        map.flyTo({ center: [lng, lat], zoom: 11.5, duration: 900 });
      } else {
        map.fitBounds(
          [
            [bbox[0], bbox[1]],
            [bbox[2], bbox[3]],
          ],
          { padding: 80, maxZoom: 11.2, duration: 900 }
        );
      }
    }
  };

  const handleClearChatResult = () => {
    setChatQueryResult(null);
  };

  const handleFocusPlant = (lng: number, lat: number) => {
    mapRef.current?.flyTo({ center: [lng, lat], zoom: 12.5, duration: 900 });
  };

  return (
    <div className="relative h-[calc(100vh-3.75rem)] w-full overflow-hidden bg-[var(--bg-secondary)]">
      {/* OpenStreetMap MapLibre Canvas */}
      <div
        ref={mapContainerRef}
        className={`h-full w-full ${drawMode !== "none" ? "cursor-crosshair" : ""}`}
      />

      {/* Cursor-Hover Feature Label Tooltip */}
      {hoverLabel && (
        <div
          className="pointer-events-none absolute z-30 max-w-[260px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/96 px-2.5 py-1.5 shadow-lg backdrop-blur"
          style={{
            left: Math.min(hoverLabel.x + 14, (mapContainerRef.current?.clientWidth || 1200) - 270),
            top: Math.max(hoverLabel.y - 44, 12),
          }}
        >
          <div className="truncate font-display text-xs font-bold text-[var(--text-primary)]">
            {hoverLabel.title}
          </div>
          {hoverLabel.sub && (
            <div className="truncate text-[10px] text-[var(--text-secondary)]">{hoverLabel.sub}</div>
          )}
        </div>
      )}

      {/* Tier 3 Regulator & Admin Unmasked Audit Banner */}
      {(tier === "tier3_regulator" || tier === "admin") && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-full border border-purple-500/40 bg-purple-950/90 px-4 py-1.5 text-[11px] font-semibold text-purple-100 shadow-lg backdrop-blur">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-purple-300" />
            {tier === "admin"
              ? "Administrator View — Unmasked Ancestral Boundaries Active (Audit Logged)"
              : "Tier 3 Regulator View — Unmasked Ancestral Boundaries Active (Audit Logged)"}
          </span>
        </div>
      )}

      {/* Left Collapsible Layer Drawer */}
      {manifest && (
        <LayerDrawer
          manifest={manifest}
          layerStates={layerStates}
          onToggleLayer={handleToggleLayer}
          onToggleCategory={handleToggleCategory}
          onOpacityChange={handleOpacityChange}
          tier={tier}
          geoHierarchy={geoHierarchy}
          geoFilter={geoFilter}
          onGeoFilterChange={handleGeoFilterChange}
          selectedStatuses={selectedStatuses}
          onToggleStatus={(st) => {
            setChatQueryResult(null);
            ensureEnergyLayersVisible(true);
            setSelectedStatuses((prev) =>
              prev.includes(st) ? prev.filter((x) => x !== st) : [...prev, st]
            );
          }}
          onClearStatuses={() => setSelectedStatuses([])}
          selectedTechnologies={selectedTechnologies}
          onToggleTechnology={(tech) => {
            setChatQueryResult(null);
            ensureEnergyLayersVisible(true);
            setSelectedTechnologies((prev) =>
              prev.includes(tech) ? prev.filter((x) => x !== tech) : [...prev, tech]
            );
          }}
          onClearTechnologies={() => setSelectedTechnologies([])}
          matchingPlantCount={matchingPlantStats.count}
          matchingPlantMw={matchingPlantStats.mw}
          matchingDoeReCount={matchingDoeReStats.count}
          matchingDoeReMw={matchingDoeReStats.mw}
          energyAssetsVisible={Boolean(layerStates["tech_power_plants"]?.visible)}
          onToggleEnergyAssets={() => handleToggleLayer("tech_power_plants")}
          onSelectCorridor={handleSelectCorridor}
          collapsed={drawerCollapsed}
          onToggleCollapse={() => setDrawerCollapsed((c) => !c)}
        />
      )}

      {/* Floating Siting, Screening & Satellite Toggle Toolbar (top-center so upper-right belongs to Feature Info Card) */}
      <div className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-1.5 shadow-lg backdrop-blur">
        <button
          type="button"
          onClick={() => setBasemapMode((m) => (m === "standard" ? "satellite" : "standard"))}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
            basemapMode === "satellite"
              ? "bg-[#015193] text-[#FDF8F0] dark:bg-[#004FFF]"
              : "text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
          }`}
          title="Toggle between OpenStreetMap Standard and Satellite Imagery"
        >
          {basemapMode === "satellite" ? (
            <>
              <MapIcon className="h-3.5 w-3.5" /> OSM Map
            </>
          ) : (
            <>
              <Satellite className="h-3.5 w-3.5" /> Satellite
            </>
          )}
        </button>

        <div className="h-4 w-px bg-[var(--border-subtle)]" />

        <button
          type="button"
          onClick={() => {
            setScreeningResult(null);
            setDraftVertices([]);
            setDrawMode(drawMode === "polygon" ? "none" : "polygon");
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
            drawMode === "polygon"
              ? "bg-[#015193] text-white"
              : "text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
          }`}
        >
          <Pentagon className="h-3.5 w-3.5" />
          Draw Site Polygon
        </button>

        <button
          type="button"
          onClick={() => {
            setScreeningResult(null);
            setDraftVertices([]);
            setDrawMode(drawMode === "point" ? "none" : "point");
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
            drawMode === "point"
              ? "bg-[#015193] text-white"
              : "text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          Drop Pin
        </button>

        {drawMode === "polygon" && draftVertices.length >= 3 && (
          <button
            type="button"
            onClick={handleFinishPolygon}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Check className="h-3.5 w-3.5" /> Screen ({draftVertices.length} pts)
          </button>
        )}

        {(drawMode !== "none" || screeningResult) && (
          <button
            type="button"
            onClick={handleClearDrawing}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/10"
            title="Clear drawing"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}

        <div className="h-4 w-px bg-[var(--border-subtle)]" />

        <button
          type="button"
          onClick={() =>
            setReportModalState({ open: true, feature: null, initialTab: "lookup" })
          }
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-tertiary)]"
          title="Check the status of a submitted data report using your ticket number"
        >
          <Ticket className="h-3.5 w-3.5 text-[#015193] dark:text-[#87B9CF]" />
          Track Report
        </button>
      </div>

      {/* Helper toast while drawing */}
      {drawMode !== "none" && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 z-20 -translate-x-1/2 rounded-full bg-[#1A1A1A]/90 px-4 py-1.5 text-xs font-medium text-white shadow-lg">
          {drawMode === "polygon"
            ? `Click on the map to place polygon vertices (${draftVertices.length} placed). Click "Screen" when ≥3 points.`
            : "Click anywhere on the map to drop a site pin and run upstream screening."}
        </div>
      )}

      {/* Loading Indicator */}
      {(loadingData || screeningLoading) && (
        <div className="absolute bottom-4 right-4 z-20 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs text-[var(--text-secondary)] shadow">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#015193]" />
          {screeningLoading ? "Running server-side safeguards screen…" : "Loading spatial baselines…"}
        </div>
      )}

      {/* Horizon Spatial Chat Bar (hidden while actively drawing) */}
      {drawMode === "none" && !screeningResult && (
        <HorizonChatBar
          result={chatQueryResult}
          onSubmitQuery={handleHorizonChatQuery}
          onClearResult={handleClearChatResult}
          onFocusPlant={handleFocusPlant}
        />
      )}

      {/* Upper-Right Clicked Feature Info Card */}
      {selectedFeature && !screeningResult && (
        <FeatureInfoCard
          feature={selectedFeature}
          onClose={() => setSelectedFeature(null)}
          onZoomTo={handleFocusPlant}
          onOpenDossier={openDossierInNotebook}
          onOpenRevisionHistory={(pid) => setAuditModalPlantId(pid)}
          onReportIssue={(f) =>
            setReportModalState({ open: true, feature: f, initialTab: "submit" })
          }
        />
      )}

      {/* Report Inaccurate / Missing Information & Ticket Lookup Modal */}
      {reportModalState.open && (
        <ReportIssueModal
          feature={reportModalState.feature}
          initialTab={reportModalState.initialTab}
          defaultReporterTier={tier}
          onClose={() =>
            setReportModalState({ open: false, feature: null, initialTab: "submit" })
          }
        />
      )}

      {/* Cryptographic Revision History & Edit Metadata Modal */}
      {auditModalPlantId && (
        <RevisionHistoryModal
          plantId={auditModalPlantId}
          defaultChangedBy={user?.email || "admin@rei-ph.org"}
          isAdmin={Boolean(user?.isAdmin)}
          adminToken={adminToken}
          onClose={() => setAuditModalPlantId(null)}
          onPlantUpdated={async (updated) => {
            try {
              const r = await fetch("/api/plants", { headers: getAuthHeaders() });
              if (r.ok) {
                const fc = (await r.json()) as FeatureCollection<Geometry>;
                setLoadedLayers((prev) => ({ ...prev, tech_power_plants: fc }));
              }
            } catch {
              // ignore refresh error
            }
            setSelectedFeature((prev) =>
              prev && prev.plantId === updated.id
                ? {
                    ...prev,
                    title: updated.name,
                    subtitle: updated.parentDeveloper || updated.operatingSpv || prev.subtitle,
                    badge: updated.technologyType,
                    currentVersion: updated.currentVersion,
                    metrics: [
                      { label: "Installed Capacity", value: `${updated.capacityMw} MW` },
                      { label: "Dependable Capacity", value: `${updated.dependableMw} MW` },
                    ],
                  }
                : prev
            );
          }}
        />
      )}

      {/* Screening Result Panel */}
      {screeningResult && (
        <ScreeningPanel
          result={screeningResult}
          user={user}
          onClose={() => setScreeningResult(null)}
          onSendToNotebook={sendScreeningToNotebook}
        />
      )}
    </div>
  );
}
