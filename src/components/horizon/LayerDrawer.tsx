"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Layers,
  MapPin,
  Shield,
  SlidersHorizontal,
  RotateCcw,
  Info,
  X,
  Eye,
  EyeOff,
} from "lucide-react";
import type {
  AccessTier,
  LayerCategoryId,
  LayerManifest,
  LayerRuntimeState,
  PilotCorridor,
} from "@/lib/types";
import {
  EMPTY_GEO_FILTER,
  PROJECT_STATUS_OPTIONS,
  TECHNOLOGY_OPTIONS,
  type GeoFilterState,
  type GeoHierarchy,
  type ProjectStatusBucket,
  type TechnologyBucket,
} from "@/lib/spatial/geoFilter";

interface LayerDrawerProps {
  manifest: LayerManifest;
  layerStates: Record<string, LayerRuntimeState>;
  onToggleLayer: (layerId: string) => void;
  onToggleCategory: (categoryId: LayerCategoryId) => void;
  onOpacityChange: (layerId: string, opacity: number) => void;
  tier: AccessTier;
  geoHierarchy: GeoHierarchy;
  geoFilter: GeoFilterState;
  onGeoFilterChange: (next: GeoFilterState) => void;
  selectedStatuses: ProjectStatusBucket[];
  onToggleStatus: (status: ProjectStatusBucket) => void;
  onClearStatuses: () => void;
  selectedTechnologies: TechnologyBucket[];
  onToggleTechnology: (tech: TechnologyBucket) => void;
  onClearTechnologies: () => void;
  matchingPlantCount: number;
  matchingPlantMw: number;
  matchingDoeReCount: number;
  matchingDoeReMw?: number;
  energyAssetsVisible: boolean;
  onToggleEnergyAssets: () => void;
  onSelectCorridor: (corridor: PilotCorridor) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

function toggleItem(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function LayerDrawer({
  manifest,
  layerStates,
  onToggleLayer,
  onToggleCategory,
  onOpacityChange,
  tier,
  geoHierarchy,
  geoFilter,
  onGeoFilterChange,
  selectedStatuses,
  onToggleStatus,
  onClearStatuses,
  selectedTechnologies,
  onToggleTechnology,
  onClearTechnologies,
  matchingPlantCount,
  matchingPlantMw,
  matchingDoeReCount,
  matchingDoeReMw = 0,
  energyAssetsVisible,
  onToggleEnergyAssets,
  onSelectCorridor,
  collapsed,
  onToggleCollapse,
}: LayerDrawerProps) {
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({
    technical: true,
    ecological: true,
    tenurial: true,
    jurisdictions: false,
  });
  const [provinceQuery, setProvinceQuery] = useState("");
  const [municipalityQuery, setMunicipalityQuery] = useState("");
  const [openInfoLayerId, setOpenInfoLayerId] = useState<string | null>(null);

  // Available Regions across selected Island Groups (or all if none selected)
  const availableRegions = useMemo(() => {
    const islands =
      geoFilter.islandGroups.length > 0 ? geoFilter.islandGroups : geoHierarchy.islandGroups;
    const set = new Set<string>();
    for (const ig of islands) {
      for (const r of geoHierarchy.regionsByIsland[ig] || []) set.add(r);
    }
    return Array.from(set).sort();
  }, [geoFilter.islandGroups, geoHierarchy]);

  // Available Provinces across selected Regions (or availableRegions if none selected)
  const availableProvinces = useMemo(() => {
    const regs = geoFilter.regions.length > 0 ? geoFilter.regions : availableRegions;
    const set = new Set<string>();
    for (const r of regs) {
      for (const p of geoHierarchy.provincesByRegion[r] || []) set.add(p);
    }
    return Array.from(set).sort();
  }, [geoFilter.regions, availableRegions, geoHierarchy]);

  // Available Municipalities across selected Provinces
  const availableMunicipalities = useMemo(() => {
    const set = new Set<string>();
    for (const p of geoFilter.provinces) {
      for (const m of geoHierarchy.municipalitiesByProvince[p] || []) set.add(m);
    }
    return Array.from(set).sort();
  }, [geoFilter.provinces, geoHierarchy]);

  const filteredProvinces = availableProvinces.filter((p) =>
    p.toLowerCase().includes(provinceQuery.trim().toLowerCase())
  );
  const filteredMunicipalities = availableMunicipalities.filter((m) =>
    m.toLowerCase().includes(municipalityQuery.trim().toLowerCase())
  );

  const hasAnyGeoFilter =
    geoFilter.islandGroups.length > 0 ||
    geoFilter.regions.length > 0 ||
    geoFilter.provinces.length > 0 ||
    geoFilter.municipalities.length > 0;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapse}
        className="absolute left-3 top-3 z-20 inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-md backdrop-blur hover:border-[#015193] dark:hover:border-[#87B9CF]"
      >
        <Layers className="h-4 w-4 text-[#015193] dark:text-[#87B9CF]" />
        Layers &amp; Filters
      </button>
    );
  }

  return (
    <aside className="absolute bottom-3 left-3 top-3 z-20 flex w-84 max-w-[90vw] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/96 shadow-xl backdrop-blur">
      <div className="rei-spectrum-bar h-[3px] w-full shrink-0" aria-hidden="true" />
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#015193] dark:text-[#87B9CF]" />
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-[var(--text-primary)]">
            Horizon Layers
          </h2>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="rounded-md px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
        >
          Hide
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-3.5 py-3">
        {/* Pilot Corridors Quick Jump */}
        <section className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <MapPin className="h-3 w-3 text-[#015193]" /> Pilot Corridors
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {manifest.corridors.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCorridor(c)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-[#015193] hover:text-[#015193]"
              >
                <div className="truncate font-semibold">{c.name}</div>
                <div className="truncate text-[10px] text-[var(--text-secondary)]">{c.reFocus}</div>
              </button>
            ))}
          </div>
        </section>

        {/* 4-Level Multi-Select Nested Philippine Geographic Filter */}
        <section className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              <SlidersHorizontal className="h-3 w-3 text-[#015193]" /> Geographic Filter (Multi)
            </span>
            {hasAnyGeoFilter && (
              <button
                type="button"
                onClick={() => {
                  setProvinceQuery("");
                  setMunicipalityQuery("");
                  onGeoFilterChange(EMPTY_GEO_FILTER);
                }}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#015193] hover:underline"
              >
                <RotateCcw className="h-2.5 w-2.5" /> Reset
              </button>
            )}
          </div>

          {/* 1. Island Groups (Multi-select pills) */}
          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              1. Island Groups
            </div>
            <div className="flex flex-wrap gap-1.5">
              {geoHierarchy.islandGroups.map((ig) => {
                const active = geoFilter.islandGroups.includes(ig);
                return (
                  <button
                    key={ig}
                    type="button"
                    onClick={() => {
                      const nextIslands = toggleItem(geoFilter.islandGroups, ig);
                      const validRegions = new Set(
                        (nextIslands.length ? nextIslands : geoHierarchy.islandGroups).flatMap(
                          (x) => geoHierarchy.regionsByIsland[x] || []
                        )
                      );
                      const nextRegions = geoFilter.regions.filter((r) => validRegions.has(r));
                      const validProvs = new Set(
                        (nextRegions.length ? nextRegions : Array.from(validRegions)).flatMap(
                          (r) => geoHierarchy.provincesByRegion[r] || []
                        )
                      );
                      const nextProvs = geoFilter.provinces.filter((p) => validProvs.has(p));
                      const validMunis = new Set(
                        nextProvs.flatMap((p) => geoHierarchy.municipalitiesByProvince[p] || [])
                      );
                      onGeoFilterChange({
                        islandGroups: nextIslands,
                        regions: nextRegions,
                        provinces: nextProvs,
                        municipalities: geoFilter.municipalities.filter((m) => validMunis.has(m)),
                      });
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "border-[#015193] bg-[#015193] text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:border-[#015193]"
                    }`}
                  >
                    {ig}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Administrative Regions (Multi-select pills) */}
          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              2. Regions ({geoFilter.regions.length || "All"})
            </div>
            <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-1.5">
              {availableRegions.map((reg) => {
                const active = geoFilter.regions.includes(reg);
                return (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => {
                      const nextRegions = toggleItem(geoFilter.regions, reg);
                      const validProvs = new Set(
                        (nextRegions.length ? nextRegions : availableRegions).flatMap(
                          (r) => geoHierarchy.provincesByRegion[r] || []
                        )
                      );
                      const nextProvs = geoFilter.provinces.filter((p) => validProvs.has(p));
                      const validMunis = new Set(
                        nextProvs.flatMap((p) => geoHierarchy.municipalitiesByProvince[p] || [])
                      );
                      onGeoFilterChange({
                        ...geoFilter,
                        regions: nextRegions,
                        provinces: nextProvs,
                        municipalities: geoFilter.municipalities.filter((m) => validMunis.has(m)),
                      });
                    }}
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition ${
                      active
                        ? "border-[#015193] bg-[#015193] text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:border-[#015193]"
                    }`}
                  >
                    {reg}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Searchable Multi-Select Provinces */}
          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              3. Provinces ({geoFilter.provinces.length || "All"})
            </div>
            {geoFilter.provinces.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {geoFilter.provinces.map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1 rounded-full bg-[#015193] px-2 py-0.5 text-[10px] font-semibold text-white"
                  >
                    {p}
                    <button
                      type="button"
                      onClick={() => {
                        const nextProvs = geoFilter.provinces.filter((x) => x !== p);
                        const validMunis = new Set(
                          nextProvs.flatMap((pr) => geoHierarchy.municipalitiesByProvince[pr] || [])
                        );
                        onGeoFilterChange({
                          ...geoFilter,
                          provinces: nextProvs,
                          municipalities: geoFilter.municipalities.filter((m) => validMunis.has(m)),
                        });
                      }}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <input
              type="text"
              value={provinceQuery}
              onChange={(e) => setProvinceQuery(e.target.value)}
              placeholder={`Search ${availableProvinces.length} provinces…`}
              aria-label="Search provinces"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] text-[var(--text-primary)] outline-none focus:border-[#015193]"
            />
            <div className="max-h-24 space-y-0.5 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-1.5">
              {filteredProvinces.map((p) => {
                const checked = geoFilter.provinces.includes(p);
                return (
                  <label
                    key={p}
                    className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--bg-secondary)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const nextProvs = toggleItem(geoFilter.provinces, p);
                        const validMunis = new Set(
                          nextProvs.flatMap((pr) => geoHierarchy.municipalitiesByProvince[pr] || [])
                        );
                        onGeoFilterChange({
                          ...geoFilter,
                          provinces: nextProvs,
                          municipalities: geoFilter.municipalities.filter((m) => validMunis.has(m)),
                        });
                      }}
                      className="h-3 w-3 accent-[#015193]"
                    />
                    <span className="truncate text-[var(--text-primary)]">{p}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 4. Searchable Multi-Select Municipalities / Cities */}
          {geoFilter.provinces.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                4. Municipalities / Cities ({geoFilter.municipalities.length || "All"})
              </div>
              {geoFilter.municipalities.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {geoFilter.municipalities.map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1 rounded-full bg-[#015193] px-2 py-0.5 text-[10px] font-semibold text-white"
                    >
                      {m}
                      <button
                        type="button"
                        onClick={() =>
                          onGeoFilterChange({
                            ...geoFilter,
                            municipalities: geoFilter.municipalities.filter((x) => x !== m),
                          })
                        }
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <input
                type="text"
                value={municipalityQuery}
                onChange={(e) => setMunicipalityQuery(e.target.value)}
                placeholder={`Search ${availableMunicipalities.length} municipalities/cities…`}
                aria-label="Search municipalities or cities"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] text-[var(--text-primary)] outline-none focus:border-[#015193]"
              />
              <div className="max-h-24 space-y-0.5 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-1.5">
                {filteredMunicipalities.map((m) => {
                  const checked = geoFilter.municipalities.includes(m);
                  return (
                    <label
                      key={m}
                      className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--bg-secondary)]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          onGeoFilterChange({
                            ...geoFilter,
                            municipalities: toggleItem(geoFilter.municipalities, m),
                          })
                        }
                        className="h-3 w-3 accent-[#015193]"
                      />
                      <span className="truncate text-[var(--text-primary)]">{m}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5 border-t border-[var(--border-subtle)]/70 pt-2 text-[11px] text-[var(--text-secondary)]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[var(--text-primary)]">Matching Plants &amp; RE:</span>
              <span className="font-semibold text-[#015193] dark:text-[#87B9CF]">
                {(matchingPlantCount + matchingDoeReCount).toLocaleString()} (
                {(matchingPlantMw + matchingDoeReMw).toLocaleString(undefined, {
                  maximumFractionDigits: 1,
                })}{" "}
                MW)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)]">
              <span>
                {matchingPlantCount.toLocaleString()} plants · {matchingDoeReCount.toLocaleString()} DOE RE
              </span>
              <button
                type="button"
                onClick={onToggleEnergyAssets}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                  energyAssetsVisible
                    ? "border-[#015193] bg-[#015193] text-white"
                    : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:border-[#015193]"
                }`}
              >
                {energyAssetsVisible ? (
                  <>
                    <Eye className="h-2.5 w-2.5" /> Shown
                  </>
                ) : (
                  <>
                    <EyeOff className="h-2.5 w-2.5" /> Show on map
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Project / Power Plant Status Filter (Multi-select) */}
        <section className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Plant &amp; Contract Status (Multi)
            </span>
            {selectedStatuses.length > 0 && (
              <button
                type="button"
                onClick={onClearStatuses}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#015193] hover:underline"
              >
                <RotateCcw className="h-2.5 w-2.5" /> All
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PROJECT_STATUS_OPTIONS.map((opt) => {
              const active = selectedStatuses.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onToggleStatus(opt.id)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? "border-[#015193] bg-[#015193] text-white"
                      : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:border-[#015193] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Technology / Fuel Type Filter (Multi-select) */}
        <section className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Technology Type (Multi)
            </span>
            {selectedTechnologies.length > 0 && (
              <button
                type="button"
                onClick={onClearTechnologies}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#015193] hover:underline"
              >
                <RotateCcw className="h-2.5 w-2.5" /> All
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TECHNOLOGY_OPTIONS.map((opt) => {
              const active = selectedTechnologies.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onToggleTechnology(opt.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? "border-[#015193] bg-[#015193] text-white"
                      : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:border-[#015193] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: active ? "#FFFFFF" : opt.color }}
                  />
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-[var(--text-secondary)]">
            Bubble area scales with MW capacity &amp; map zoom.
          </p>
        </section>

        {/* Google Earth-Style Nested Folder Tree with Tri-State Checkboxes & Layer "i" Info Icons */}
        <section className="space-y-2">
          {manifest.categories.map((cat) => {
            const visibleLayers = cat.layers.filter(
              (l) => !l.hiddenInLayerDrawer && !l.mergedIntoLayerId
            );
            const checkedCount = visibleLayers.filter((l) => layerStates[l.id]?.visible).length;
            const allChecked = visibleLayers.length > 0 && checkedCount === visibleLayers.length;
            const someChecked = checkedCount > 0 && !allChecked;
            const isOpen = openFolders[cat.id] ?? true;

            return (
              <div
                key={cat.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/70"
              >
                <div className="flex items-center gap-2 px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => setOpenFolders((prev) => ({ ...prev, [cat.id]: !isOpen }))}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    aria-label={`Toggle ${cat.label} folder`}
                  >
                    {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  <input
                    type="checkbox"
                    checked={allChecked}
                    ref={(el) => {
                      if (el) el.indeterminate = someChecked;
                    }}
                    onChange={() => onToggleCategory(cat.id)}
                    className="h-3.5 w-3.5 accent-[#015193]"
                  />
                  <span className="flex-1 text-xs font-semibold text-[var(--text-primary)]">{cat.label}</span>
                  <span className="text-[10px] text-[var(--text-secondary)]">
                    {checkedCount}/{visibleLayers.length}
                  </span>
                </div>

                {isOpen && (
                  <div className="space-y-2 border-t border-[var(--border-subtle)] px-3 py-2.5">
                    {visibleLayers.map((layer) => {
                      const state = layerStates[layer.id] || { visible: false, opacity: layer.fillOpacity };
                      const infoOpen = openInfoLayerId === layer.id;

                      return (
                        <div key={layer.id} className="space-y-1.5">
                          <div className="flex items-start gap-1.5">
                            <label className="flex flex-1 cursor-pointer items-start gap-2 text-xs">
                              <input
                                type="checkbox"
                                checked={state.visible}
                                onChange={() => onToggleLayer(layer.id)}
                                className="mt-0.5 h-3.5 w-3.5 accent-[#015193]"
                              />
                              <span
                                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm"
                                style={{ backgroundColor: layer.color }}
                              />
                              <span className="flex-1 leading-tight text-[var(--text-primary)]">
                                {layer.name}
                                {layer.simulated ? (
                                  <span
                                    title="Simulated / illustrative overlay — not an official nationwide boundary"
                                    className="ml-1.5 inline-flex items-center rounded bg-amber-500/18 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-800 dark:text-amber-300"
                                  >
                                    Sim
                                  </span>
                                ) : (
                                  <span
                                    title="Official / authoritative baseline dataset"
                                    className="ml-1.5 inline-flex items-center rounded bg-emerald-600/14 px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-800 dark:text-emerald-300"
                                  >
                                    Official
                                  </span>
                                )}
                                {layer.communityShield && tier !== "tier3_regulator" && tier !== "admin" && (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-purple-600/15 px-1 py-0.5 text-[9px] font-semibold text-purple-700 dark:text-purple-300">
                                    <Shield className="h-2.5 w-2.5" /> 1km Shield
                                  </span>
                                )}
                              </span>
                            </label>

                            {/* Layer "i" Info Icon */}
                            <button
                              type="button"
                              onClick={() => setOpenInfoLayerId(infoOpen ? null : layer.id)}
                              aria-label={`About ${layer.name}`}
                              title={`About ${layer.name}`}
                              className={`mt-0.5 shrink-0 rounded-full p-0.5 transition ${
                                infoOpen
                                  ? "bg-[#015193] text-white"
                                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[#015193]"
                              }`}
                            >
                              <Info className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Expandable Layer Explanation Card */}
                          {infoOpen && (
                            <div className="ml-5 rounded-lg border border-[#015193]/30 bg-[var(--bg-primary)] p-2.5 text-[11px] leading-relaxed shadow-sm">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[var(--text-primary)]">About this Layer</span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                    layer.sensitivity === "no_go"
                                      ? "bg-red-600/15 text-red-700 dark:text-red-300"
                                      : layer.sensitivity === "conditional"
                                      ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                                      : "bg-[#015193]/12 text-[#015193] dark:text-[#87B9CF]"
                                  }`}
                                >
                                  {layer.sensitivity === "no_go"
                                    ? "NO-GO Baseline"
                                    : layer.sensitivity === "conditional"
                                    ? "Conditional / Safeguard"
                                    : "Informational"}
                                </span>
                              </div>
                              {layer.simulated ? (
                                <div className="mt-1.5 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                                  <strong>Simulated Overlay (Sim):</strong> Illustrative sandbox data for demonstration only — not official statutory boundaries.
                                </div>
                              ) : (
                                <div className="mt-1.5 rounded border border-emerald-600/30 bg-emerald-600/10 px-2 py-1 text-[10px] font-medium text-emerald-800 dark:text-emerald-300">
                                  <strong>Official Baseline:</strong> Grounded in authoritative international or Philippine registry records.
                                </div>
                              )}
                              <p className="mt-1.5 text-[var(--text-secondary)]">{layer.description}</p>
                              <p className="mt-1.5 text-[10px] text-[var(--text-secondary)]">
                                <strong>Source:</strong> {layer.sourceAttribution}
                              </p>
                            </div>
                          )}

                          {state.visible && (
                            <div className="flex items-center gap-2 pl-6">
                              <span className="text-[10px] text-[var(--text-secondary)]">Opacity</span>
                              <input
                                type="range"
                                min={0.1}
                                max={1}
                                step={0.05}
                                value={state.opacity}
                                onChange={(e) => onOpacityChange(layer.id, Number(e.target.value))}
                                className="h-1 flex-1 accent-[#015193]"
                              />
                              <span className="w-7 text-right text-[10px] text-[var(--text-secondary)]">
                                {Math.round(state.opacity * 100)}%
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </aside>
  );
}
