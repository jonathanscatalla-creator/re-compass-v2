"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Database,
  Plus,
  Search,
  Pencil,
  Trash2,
  RotateCcw,
  History,
  ChevronLeft,
  ChevronRight,
  Loader2,
  ClipboardList,
  AlertCircle,
  X,
  CheckCircle2,
  Flag,
} from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import { PlantEditorModal } from "@/components/admin/PlantEditorModal";
import { LayerFeatureEditorModal } from "@/components/admin/LayerFeatureEditorModal";
import { AdminReportsPanel } from "@/components/admin/AdminReportsPanel";
import { RevisionHistoryModal } from "@/components/horizon/RevisionHistoryModal";
import type { PowerPlantRow, SpatialFeatureAuditRow } from "@/db/schema";
import type { LayerDefinition, LayerManifest } from "@/lib/types";
import type {
  AdminLayerFeatureRecord,
  LayerSummaryCounts,
} from "@/services/layerFeatureService";

type FilterBucket = "all" | "modified" | "added" | "deleted";

interface OverviewResponse {
  manifest: LayerManifest;
  mutationCounts: Record<string, LayerSummaryCounts>;
  plantStats: { active: number; modified: number; deleted: number };
  recentAudit: SpatialFeatureAuditRow[];
  reportCounts?: {
    all: number;
    open: number;
    in_review: number;
    resolved: number;
    dismissed: number;
  };
}

const POWER_PLANT_LAYER_ID = "tech_power_plants";
const AUDIT_VIEW_ID = "__audit_log__";
const REPORTS_VIEW_ID = "__issue_reports__";
const PAGE_SIZE = 20;

export function AdminDatabaseWorkspace() {
  const { user, adminToken, bumpDataVersion } = useAppState();
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(POWER_PLANT_LAYER_ID);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterBucket>("all");
  const [page, setPage] = useState(1);

  // Power plant rows
  const [plants, setPlants] = useState<PowerPlantRow[]>([]);
  const [loadingPlants, setLoadingPlants] = useState(false);

  // Generic spatial layer rows
  const [layerFeatures, setLayerFeatures] = useState<AdminLayerFeatureRecord[]>([]);
  const [layerTotal, setLayerTotal] = useState(0);
  const [layerCounts, setLayerCounts] = useState({ active: 0, modified: 0, added: 0, deleted: 0 });
  const [sampleKeys, setSampleKeys] = useState<string[]>([]);
  const [loadingLayerFeatures, setLoadingLayerFeatures] = useState(false);

  // Modals & notifications
  const [plantModalState, setPlantModalState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    plant: PowerPlantRow | null;
  }>({ open: false, mode: "create", plant: null });

  const [layerModalState, setLayerModalState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    feature: AdminLayerFeatureRecord | null;
  }>({ open: false, mode: "create", feature: null });

  const [historyPlantId, setHistoryPlantId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "plant" | "layer";
    id: string;
    name: string;
  } | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const loadOverview = useCallback(async () => {
    if (!adminToken) return;
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await fetch("/api/admin/layers", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as OverviewResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to load database overview.");
      setOverview(data);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : "Failed to load database overview.");
    } finally {
      setLoadingOverview(false);
    }
  }, [adminToken]);

  const loadPlants = useCallback(async () => {
    if (!adminToken) return;
    setLoadingPlants(true);
    try {
      const res = await fetch("/api/plants?format=rows&includeDeleted=1", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as { items?: PowerPlantRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to load power plants.");
      setPlants(data.items || []);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : "Failed to load power plants.");
    } finally {
      setLoadingPlants(false);
    }
  }, [adminToken]);

  const loadLayerFeatures = useCallback(async () => {
    if (
      !adminToken ||
      selectedDatasetId === POWER_PLANT_LAYER_ID ||
      selectedDatasetId === AUDIT_VIEW_ID ||
      selectedDatasetId === REPORTS_VIEW_ID
    ) {
      return;
    }
    setLoadingLayerFeatures(true);
    try {
      const params = new URLSearchParams({
        search,
        filter,
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      const res = await fetch(
        `/api/admin/layers/${encodeURIComponent(selectedDatasetId)}/features?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      const data = (await res.json()) as {
        items?: AdminLayerFeatureRecord[];
        total?: number;
        counts?: { active: number; modified: number; added: number; deleted: number };
        sampleKeys?: string[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Failed to load features.");
      setLayerFeatures(data.items || []);
      setLayerTotal(data.total || 0);
      if (data.counts) setLayerCounts(data.counts);
      setSampleKeys(data.sampleKeys || []);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : "Failed to load features.");
    } finally {
      setLoadingLayerFeatures(false);
    }
  }, [adminToken, selectedDatasetId, search, filter, page]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (selectedDatasetId === POWER_PLANT_LAYER_ID) {
      loadPlants();
    } else if (selectedDatasetId !== AUDIT_VIEW_ID && selectedDatasetId !== REPORTS_VIEW_ID) {
      loadLayerFeatures();
    }
  }, [selectedDatasetId, loadPlants, loadLayerFeatures]);

  const allLayerDefs = useMemo(() => {
    if (!overview) return [] as (LayerDefinition & { categoryLabel: string })[];
    return overview.manifest.categories.flatMap((cat) =>
      cat.layers.map((layer) => ({ ...layer, categoryLabel: cat.label }))
    );
  }, [overview]);

  const activeLayerDef = useMemo(
    () => allLayerDefs.find((l) => l.id === selectedDatasetId) || null,
    [allLayerDefs, selectedDatasetId]
  );

  // Client-side filter + paginate Power Plants
  const filteredPlants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plants.filter((p) => {
      if (filter === "deleted") {
        if (p.isDeleted !== 1) return false;
      } else if (filter === "modified") {
        if (p.isDeleted === 1 || p.currentVersion <= 1) return false;
      } else if (filter === "added") {
        if (p.isDeleted === 1 || p.sourceDataset !== "Admin Database Entry") return false;
      } else {
        if (p.isDeleted === 1) return false;
      }

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.plantCode.toLowerCase().includes(q) ||
        p.technologyType.toLowerCase().includes(q) ||
        p.province.toLowerCase().includes(q) ||
        p.region.toLowerCase().includes(q) ||
        p.parentDeveloper.toLowerCase().includes(q) ||
        p.status.toLowerCase().includes(q)
      );
    });
  }, [plants, search, filter]);

  const paginatedPlants = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredPlants.slice(start, start + PAGE_SIZE);
  }, [filteredPlants, page]);

  const plantLocalCounts = useMemo(() => {
    let active = 0;
    let modified = 0;
    let added = 0;
    let deleted = 0;
    for (const p of plants) {
      if (p.isDeleted === 1) {
        deleted += 1;
      } else {
        active += 1;
        if (p.currentVersion > 1) modified += 1;
        if (p.sourceDataset === "Admin Database Entry") added += 1;
      }
    }
    return { active, modified, added, deleted };
  }, [plants]);

  const handleDatasetChange = (id: string) => {
    setSelectedDatasetId(id);
    setSearch("");
    setFilter("all");
    setPage(1);
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget || !adminToken) return;
    if (!deleteReason.trim()) return;

    setDeleting(true);
    try {
      const url =
        deleteTarget.kind === "plant"
          ? `/api/plants/${encodeURIComponent(deleteTarget.id)}`
          : `/api/admin/layers/${encodeURIComponent(selectedDatasetId)}/features/${encodeURIComponent(
              deleteTarget.id
            )}`;

      const res = await fetch(url, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          changedBy: user?.email || "admin",
          reason: deleteReason.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to remove feature.");

      setDeleteTarget(null);
      setDeleteReason("");
      bumpDataVersion();
      showToast(`Removed "${deleteTarget.name}" from active database & map.`);
      await Promise.all([
        loadOverview(),
        deleteTarget.kind === "plant" ? loadPlants() : loadLayerFeatures(),
      ]);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : "Failed to remove feature.");
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (kind: "plant" | "layer", id: string, name: string) => {
    if (!adminToken) return;
    try {
      const url =
        kind === "plant"
          ? `/api/plants/${encodeURIComponent(id)}`
          : `/api/admin/layers/${encodeURIComponent(selectedDatasetId)}/features/${encodeURIComponent(
              id
            )}`;

      const res = await fetch(url, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          action: "restore",
          changedBy: user?.email || "admin",
          reason: "Restored by administrator",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to restore feature.");

      bumpDataVersion();
      showToast(`Restored "${name}" to active dataset.`);
      await Promise.all([
        loadOverview(),
        kind === "plant" ? loadPlants() : loadLayerFeatures(),
      ]);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : "Failed to restore feature.");
    }
  };

  if (!user?.isAdmin || !adminToken) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.75rem)] max-w-xl flex-col items-center justify-center px-4 text-center">
        <AlertCircle className="h-8 w-8 text-amber-600" />
        <h1 className="mt-3 font-display text-xl font-bold text-[var(--text-primary)]">
          Administrator Authentication Required
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Sign out and select the Administrator option on the login screen to access the feature database console.
        </p>
      </main>
    );
  }

  const isPowerPlants = selectedDatasetId === POWER_PLANT_LAYER_ID;
  const isAuditView = selectedDatasetId === AUDIT_VIEW_ID;
  const isReportsView = selectedDatasetId === REPORTS_VIEW_ID;
  const isGovernanceView = isAuditView || isReportsView;
  const totalItems = isPowerPlants ? filteredPlants.length : layerTotal;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const counts = isPowerPlants ? plantLocalCounts : layerCounts;
  const isLoadingTable = isPowerPlants ? loadingPlants : loadingLayerFeatures;

  return (
    <div className="flex min-h-[calc(100vh-3.75rem)] bg-[var(--bg-primary)]">
      {/* Left Dataset Navigation Sidebar (260px) */}
      <aside className="hidden w-[264px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] md:flex">
        <div className="border-b border-[var(--border-subtle)] px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#015193] dark:text-[#87B9CF]" />
            <span className="font-display text-sm font-bold text-[var(--text-primary)]">
              Spatial Feature Database
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {user.email}
          </p>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {loadingOverview && !overview ? (
            <div className="space-y-2 px-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-8 animate-pulse rounded-lg bg-[var(--bg-tertiary)]"
                />
              ))}
            </div>
          ) : (
            overview?.manifest.categories.map((cat) => (
              <div key={cat.id}>
                <div className="mb-1.5 px-2 text-[11px] font-semibold text-[var(--text-secondary)]">
                  {cat.label}
                </div>
                <div className="space-y-0.5">
                  {cat.layers.map((layer) => {
                    const active = selectedDatasetId === layer.id;
                    const isPlants = layer.id === POWER_PLANT_LAYER_ID;
                    const mut = overview.mutationCounts[layer.id];
                    const changeTotal = isPlants
                      ? overview.plantStats.modified + overview.plantStats.deleted
                      : (mut?.added || 0) + (mut?.modified || 0) + (mut?.deleted || 0);

                    return (
                      <button
                        key={layer.id}
                        type="button"
                        onClick={() => handleDatasetChange(layer.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          active
                            ? "bg-[#015193] font-semibold text-white"
                            : "text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                        }`}
                      >
                        <span className="truncate">{layer.name}</span>
                        {changeTotal > 0 && (
                          <span
                            className={`shrink-0 font-mono text-[10px] tabular-nums ${
                              active ? "text-white/85" : "text-[#015193] dark:text-[#87B9CF]"
                            }`}
                          >
                            {changeTotal}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}

          <div className="space-y-1 border-t border-[var(--border-subtle)] pt-3">
            <div className="mb-1.5 px-2 text-[11px] font-semibold text-[var(--text-secondary)]">
              Governance &amp; Reports
            </div>
            <button
              type="button"
              onClick={() => handleDatasetChange(REPORTS_VIEW_ID)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                isReportsView
                  ? "bg-[#015193] font-semibold text-white"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Flag className="h-3.5 w-3.5" />
                Issue Reports Log
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  isReportsView
                    ? "text-white/85"
                    : (overview?.reportCounts?.open ?? 0) > 0
                    ? "font-bold text-red-600 dark:text-red-400"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {(overview?.reportCounts?.open ?? 0) > 0
                  ? `${overview?.reportCounts?.open} open`
                  : overview?.reportCounts?.all ?? 0}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleDatasetChange(AUDIT_VIEW_ID)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                isAuditView
                  ? "bg-[#015193] font-semibold text-white"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <ClipboardList className="h-3.5 w-3.5" />
                Recent Layer Activity
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  isAuditView ? "text-white/85" : "text-[var(--text-secondary)]"
                }`}
              >
                {overview?.recentAudit.length ?? 0}
              </span>
            </button>
          </div>
        </nav>
      </aside>

      {/* Main Database Viewport */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top Contextual Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <span>Database</span>
              <span aria-hidden="true">/</span>
              <span>{isGovernanceView ? "Governance" : activeLayerDef?.categoryLabel || "Dataset"}</span>
              {!isGovernanceView && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {activeLayerDef?.name || selectedDatasetId}
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-1 font-display text-xl font-bold text-[var(--text-primary)]">
              {isReportsView
                ? "User Issue Reports & Dispositions"
                : isAuditView
                ? "Recent Spatial Layer Activity"
                : activeLayerDef?.name || "Feature Records"}
            </h1>
            {isReportsView ? (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Review inaccurate or missing metadata reports submitted from Horizon feature cards, assign dispositions, and notify reporters by email.
              </p>
            ) : !isAuditView && activeLayerDef ? (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {activeLayerDef.sourceAttribution} · {counts.active.toLocaleString()} active ·{" "}
                {counts.modified.toLocaleString()} modified · {counts.added.toLocaleString()} added ·{" "}
                {counts.deleted.toLocaleString()} removed
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {/* Mobile dataset switcher */}
            <select
              aria-label="Select Dataset"
              value={selectedDatasetId}
              onChange={(e) => handleDatasetChange(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-2 text-xs text-[var(--text-primary)] md:hidden"
            >
              {allLayerDefs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
              <option value={REPORTS_VIEW_ID}>Issue Reports Log</option>
              <option value={AUDIT_VIEW_ID}>Recent Layer Activity</option>
            </select>

            {!isGovernanceView && (
              <button
                type="button"
                onClick={() => {
                  if (isPowerPlants) {
                    setPlantModalState({ open: true, mode: "create", plant: null });
                  } else {
                    setLayerModalState({ open: true, mode: "create", feature: null });
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition hover:bg-[#013F75]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Feature
              </button>
            )}
          </div>
        </div>

        {/* Toast & Error Banners */}
        {toast && (
          <div className="flex items-center justify-between gap-2 border-b border-emerald-600/25 bg-emerald-600/10 px-6 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {toast}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded p-0.5 hover:bg-emerald-600/15"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {overviewError && (
          <div className="flex items-center justify-between gap-2 border-b border-red-500/30 bg-red-500/10 px-6 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
            <span>{overviewError}</span>
            <button
              type="button"
              onClick={() => setOverviewError(null)}
              className="rounded p-0.5 hover:bg-red-500/15"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {isReportsView ? (
          <AdminReportsPanel
            adminToken={adminToken}
            onToast={showToast}
            onCountsChanged={(nextCounts) =>
              setOverview((prev) => (prev ? { ...prev, reportCounts: nextCounts } : prev))
            }
          />
        ) : isAuditView ? (
          /* Recent Spatial Layer Audit Activity */
          <div className="flex-1 overflow-auto p-6">
            <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]">
              {!overview?.recentAudit.length ? (
                <div className="px-6 py-16 text-center">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    No layer metadata changes recorded yet
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Add, modify, or remove any feature in a spatial layer to see its audit entry here. Power plant revisions are also tracked in each plant&apos;s SHA-256 Revision History.
                  </p>
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[11px] font-semibold text-[var(--text-secondary)]">
                      <th className="px-4 py-2.5">Timestamp</th>
                      <th className="px-4 py-2.5">Layer</th>
                      <th className="px-4 py-2.5">Feature</th>
                      <th className="px-4 py-2.5">Action</th>
                      <th className="px-4 py-2.5">Actor</th>
                      <th className="px-4 py-2.5">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {overview.recentAudit.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[var(--bg-secondary)]/60">
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                          {new Date(entry.timestamp).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]">
                          {allLayerDefs.find((l) => l.id === entry.layerId)?.name || entry.layerId}
                        </td>
                        <td className="px-4 py-2.5 text-[var(--text-primary)]">
                          {entry.featureName || entry.featureKey}
                        </td>
                        <td className="px-4 py-2.5 font-medium capitalize text-[#015193] dark:text-[#87B9CF]">
                          {entry.action}
                        </td>
                        <td className="px-4 py-2.5 text-[var(--text-secondary)]">{entry.changedBy}</td>
                        <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                          {entry.changeReason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : (
          /* Feature Data Grid Toolbar + Table */
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 px-6 py-3">
              <div className="relative w-full max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search features by name, province, developer, or attribute…"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-0.5">
                {(
                  [
                    { key: "all", label: `Active (${counts.active})` },
                    { key: "modified", label: `Modified (${counts.modified})` },
                    { key: "added", label: `Added (${counts.added})` },
                    { key: "deleted", label: `Removed (${counts.deleted})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setFilter(tab.key);
                      setPage(1);
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition tabular-nums ${
                      filter === tab.key
                        ? "bg-[#015193] text-white"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-auto px-6 py-4">
              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]">
                {isLoadingTable ? (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="flex h-11 items-center gap-4 px-4">
                        <div className="h-3.5 w-1/3 animate-pulse rounded bg-[var(--bg-tertiary)]" />
                        <div className="h-3.5 w-1/5 animate-pulse rounded bg-[var(--bg-tertiary)]" />
                        <div className="h-3.5 w-1/6 animate-pulse rounded bg-[var(--bg-tertiary)]" />
                        <div className="ml-auto h-3.5 w-24 animate-pulse rounded bg-[var(--bg-tertiary)]" />
                      </div>
                    ))}
                  </div>
                ) : isPowerPlants ? (
                  paginatedPlants.length === 0 ? (
                    <div className="px-6 py-16 text-center">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        No power plant records match this view
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Adjust your search filter or add a new power plant feature to the SQLite database.
                      </p>
                      <button
                        type="button"
                        onClick={() => setPlantModalState({ open: true, mode: "create", plant: null })}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white hover:bg-[#013F75]"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Power Plant
                      </button>
                    </div>
                  ) : (
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[11px] font-semibold text-[var(--text-secondary)]">
                          <th className="px-4 py-2.5">Facility</th>
                          <th className="px-3 py-2.5">Technology · Status</th>
                          <th className="px-3 py-2.5 text-right">Capacity (MW)</th>
                          <th className="px-3 py-2.5">Location</th>
                          <th className="px-3 py-2.5 text-right">Coordinates</th>
                          <th className="px-3 py-2.5 text-right">Rev</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {paginatedPlants.map((plant) => (
                          <tr
                            key={plant.id}
                            className="h-11 transition hover:bg-[var(--bg-secondary)]/60"
                          >
                            <td className="max-w-[260px] px-4 py-2">
                              <div className="truncate font-semibold text-[var(--text-primary)]">
                                {plant.name}
                              </div>
                              <div className="truncate text-[11px] text-[var(--text-secondary)]">
                                {[plant.plantCode, plant.parentDeveloper || plant.operatingSpv]
                                  .filter(Boolean)
                                  .join(" · ") || "—"}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-[var(--text-primary)]">
                              <span>{plant.technologyType}</span>
                              <span className="mx-1.5 text-[var(--text-secondary)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[var(--text-secondary)]">{plant.status}</span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-[var(--text-primary)]">
                              {plant.capacityMw.toFixed(2)}
                            </td>
                            <td className="max-w-[180px] truncate px-3 py-2 text-[var(--text-secondary)]">
                              {[plant.province, plant.region].filter(Boolean).join(", ") ||
                                plant.islandGroup}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                              {plant.latitude.toFixed(4)}, {plant.longitude.toFixed(4)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                              v{plant.currentVersion}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPlantModalState({ open: true, mode: "edit", plant })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[#015193]"
                                >
                                  <Pencil className="h-3 w-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setHistoryPlantId(plant.id)}
                                  title="View SHA-256 Revision History"
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[#015193] hover:text-[var(--text-primary)]"
                                >
                                  <History className="h-3 w-3" />
                                </button>
                                {plant.isDeleted === 1 ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRestore("plant", plant.id, plant.name)}
                                    className="inline-flex items-center gap-1 rounded-md border border-emerald-600/40 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-600/10 dark:text-emerald-300"
                                  >
                                    <RotateCcw className="h-3 w-3" /> Restore
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        kind: "plant",
                                        id: plant.id,
                                        name: plant.name,
                                      })
                                    }
                                    title="Remove feature"
                                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-red-500/50 hover:text-red-600"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                ) : layerFeatures.length === 0 ? (
                  <div className="px-6 py-16 text-center">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      No features match this filter
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Clear your search query or add a new feature record to {activeLayerDef?.name}.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setLayerModalState({ open: true, mode: "create", feature: null })
                      }
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white hover:bg-[#013F75]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Feature
                    </button>
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[11px] font-semibold text-[var(--text-secondary)]">
                        <th className="px-4 py-2.5">Feature Name</th>
                        <th className="px-3 py-2.5">Geometry</th>
                        <th className="px-3 py-2.5 text-right">Centroid</th>
                        <th className="px-3 py-2.5 text-right">Attributes</th>
                        <th className="px-3 py-2.5">State</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {layerFeatures.map((feat) => (
                        <tr
                          key={feat.featureKey}
                          className="h-11 transition hover:bg-[var(--bg-secondary)]/60"
                        >
                          <td className="max-w-[300px] px-4 py-2">
                            <div className="truncate font-semibold text-[var(--text-primary)]">
                              {feat.displayName}
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-secondary)]">
                              {feat.subtitle || feat.featureKey}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--text-secondary)]">
                            {feat.geometryType}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                            {feat.centroid
                              ? `${feat.centroid[1].toFixed(4)}, ${feat.centroid[0].toFixed(4)}`
                              : "—"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-[var(--text-primary)]">
                            {Object.keys(feat.properties).length}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-[11px] font-medium capitalize">
                            <span
                              className={
                                feat.mutationState === "deleted"
                                  ? "text-red-600 dark:text-red-400"
                                  : feat.mutationState === "added"
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : feat.mutationState === "modified"
                                  ? "text-[#015193] dark:text-[#87B9CF]"
                                  : "text-[var(--text-secondary)]"
                              }
                            >
                              {feat.mutationState === "deleted" ? "Removed" : feat.mutationState}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              {feat.mutationState !== "deleted" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLayerModalState({
                                      open: true,
                                      mode: "edit",
                                      feature: feat,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[#015193]"
                                >
                                  <Pencil className="h-3 w-3" /> Edit Metadata
                                </button>
                              )}
                              {feat.mutationState === "deleted" ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRestore("layer", feat.featureKey, feat.displayName)
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-600/40 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-600/10 dark:text-emerald-300"
                                >
                                  <RotateCcw className="h-3 w-3" /> Restore
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: "layer",
                                      id: feat.featureKey,
                                      name: feat.displayName,
                                    })
                                  }
                                  title="Remove feature"
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-red-500/50 hover:text-red-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Pagination Footer */}
              {totalItems > 0 && (
                <div className="mt-3 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span className="tabular-nums">
                    Showing {Math.min((page - 1) * PAGE_SIZE + 1, totalItems)}–
                    {Math.min(page * PAGE_SIZE, totalItems)} of {totalItems.toLocaleString()} features
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" /> Previous
                    </button>
                    <span className="px-2 font-mono text-[11px] tabular-nums">
                      {page} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40"
                    >
                      Next <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Power Plant Create/Edit Modal */}
      {plantModalState.open && (
        <PlantEditorModal
          mode={plantModalState.mode}
          plant={plantModalState.plant}
          adminEmail={user.email}
          adminToken={adminToken}
          onClose={() => setPlantModalState({ open: false, mode: "create", plant: null })}
          onSaved={async () => {
            const wasCreate = plantModalState.mode === "create";
            setPlantModalState({ open: false, mode: "create", plant: null });
            bumpDataVersion();
            showToast(
              wasCreate
                ? "Added new power plant record with v1 GENESIS hash."
                : "Saved updated power plant metadata revision."
            );
            await Promise.all([loadOverview(), loadPlants()]);
          }}
        />
      )}

      {/* Generic Spatial Layer Create/Edit Modal */}
      {layerModalState.open && activeLayerDef && (
        <LayerFeatureEditorModal
          mode={layerModalState.mode}
          layer={activeLayerDef}
          feature={layerModalState.feature}
          sampleKeys={sampleKeys}
          adminEmail={user.email}
          adminToken={adminToken}
          onClose={() => setLayerModalState({ open: false, mode: "create", feature: null })}
          onSaved={async () => {
            const wasCreate = layerModalState.mode === "create";
            setLayerModalState({ open: false, mode: "create", feature: null });
            bumpDataVersion();
            showToast(
              wasCreate
                ? `Added new feature to ${activeLayerDef.name}.`
                : `Saved metadata changes in ${activeLayerDef.name}.`
            );
            await Promise.all([loadOverview(), loadLayerFeatures()]);
          }}
        />
      )}

      {/* SHA-256 Revision History Modal for Power Plants */}
      {historyPlantId && (
        <RevisionHistoryModal
          plantId={historyPlantId}
          defaultChangedBy={user.email}
          adminToken={adminToken}
          isAdmin={true}
          onClose={() => setHistoryPlantId(null)}
          onPlantUpdated={async () => {
            bumpDataVersion();
            await Promise.all([loadOverview(), loadPlants()]);
          }}
        />
      )}

      {/* Remove Feature Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#192B41]/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleConfirmDelete}
            className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-6 shadow-2xl"
          >
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Remove Feature from Active Database
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">{deleteTarget.name}</strong> will be
              removed from the active dataset and Horizon map. The action is recorded in the audit
              log and can be restored from the Removed tab.
            </p>
            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold text-[var(--text-primary)]">
                Removal Reason *
              </label>
              <input
                type="text"
                required
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="e.g., Duplicate entry / Decommissioned facility"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-red-500"
              />
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteReason("");
                }}
                className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deleting || !deleteReason.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Remove Feature
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
