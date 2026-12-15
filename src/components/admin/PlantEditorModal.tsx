"use client";

import React, { useState } from "react";
import { X, Loader2, Save, Plus } from "lucide-react";
import type { PowerPlantRow } from "@/db/schema";

interface PlantEditorModalProps {
  mode: "create" | "edit";
  plant?: PowerPlantRow | null;
  adminEmail: string;
  adminToken: string;
  onClose: () => void;
  onSaved: () => void;
}

const TECHNOLOGY_OPTIONS = [
  "Solar",
  "Wind",
  "Hydro",
  "Geothermal",
  "Biomass",
  "Battery Storage",
  "Coal",
  "Natural Gas",
  "Oil-Based",
  "Oil-Based (SPUG)",
  "Other",
];

const STATUS_OPTIONS = [
  "Operational",
  "Under Construction",
  "Committed",
  "Permitted",
  "Indicative",
  "Proposed",
  "Standby",
  "Decommissioned",
];

const ISLAND_GROUPS = ["Luzon", "Visayas", "Mindanao"];

export function PlantEditorModal({
  mode,
  plant,
  adminEmail,
  adminToken,
  onClose,
  onSaved,
}: PlantEditorModalProps) {
  const [name, setName] = useState(plant?.name || "");
  const [plantCode, setPlantCode] = useState(plant?.plantCode || "");
  const [technologyType, setTechnologyType] = useState(plant?.technologyType || "Solar");
  const [technologySubtype, setTechnologySubtype] = useState(plant?.technologySubtype || "");
  const [status, setStatus] = useState(plant?.status || "Operational");
  const [capacityMw, setCapacityMw] = useState(plant ? String(plant.capacityMw) : "0");
  const [dependableMw, setDependableMw] = useState(plant ? String(plant.dependableMw) : "0");
  const [latitude, setLatitude] = useState(plant ? String(plant.latitude) : "14.37");
  const [longitude, setLongitude] = useState(plant ? String(plant.longitude) : "121.25");
  const [islandGroup, setIslandGroup] = useState(plant?.islandGroup || "Luzon");
  const [region, setRegion] = useState(plant?.region || "");
  const [province, setProvince] = useState(plant?.province || "");
  const [municipality, setMunicipality] = useState(plant?.municipality || "");
  const [barangay, setBarangay] = useState(plant?.barangay || "");
  const [operatingSpv, setOperatingSpv] = useState(plant?.operatingSpv || "");
  const [parentDeveloper, setParentDeveloper] = useState(plant?.parentDeveloper || "");
  const [engineModel, setEngineModel] = useState(plant?.engineModel || "");
  const [operatingHours, setOperatingHours] = useState(plant?.operatingHours || "");
  const [cod, setCod] = useState(plant?.cod || "");
  const [permitting, setPermitting] = useState(plant?.permitting || "");
  const [marketType, setMarketType] = useState(plant?.marketType || "");
  const [sourceDataset, setSourceDataset] = useState(plant?.sourceDataset || "Admin Database Entry");
  const [sourceSheet, setSourceSheet] = useState(plant?.sourceSheet || "");
  const [coordinateSource, setCoordinateSource] = useState(plant?.coordinateSource || "Admin Verified");
  const [reason, setReason] = useState(
    mode === "create" ? "Added new power plant record via Admin Database Console" : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Facility name is required.");
      return;
    }
    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90) {
      setError("Latitude must be a number between -90 and 90.");
      return;
    }
    if (!Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180) {
      setError("Longitude must be a number between -180 and 180.");
      return;
    }
    if (!reason.trim()) {
      setError("Please provide a change reason for the SHA-256 audit log.");
      return;
    }

    const payload = {
      plantCode: plantCode.trim(),
      name: name.trim(),
      technologyType: technologyType.trim(),
      technologySubtype: technologySubtype.trim(),
      status: status.trim(),
      capacityMw: Number(capacityMw) || 0,
      dependableMw: Number(dependableMw) || 0,
      latitude: latNum,
      longitude: lngNum,
      islandGroup: islandGroup.trim(),
      region: region.trim(),
      province: province.trim(),
      municipality: municipality.trim(),
      barangay: barangay.trim(),
      operatingSpv: operatingSpv.trim(),
      parentDeveloper: parentDeveloper.trim(),
      engineModel: engineModel.trim(),
      operatingHours: operatingHours.trim(),
      cod: cod.trim(),
      permitting: permitting.trim(),
      marketType: marketType.trim(),
      sourceDataset: sourceDataset.trim(),
      sourceSheet: sourceSheet.trim(),
      coordinateSource: coordinateSource.trim(),
    };

    setSaving(true);
    try {
      const url = mode === "create" ? "/api/plants" : `/api/plants/${plant!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const body =
        mode === "create"
          ? { data: payload, changedBy: adminEmail, reason: reason.trim() }
          : { updatedData: payload, changedBy: adminEmail, reason: reason.trim() };

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to save power plant record.");
      }

      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save power plant record.");
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    "w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]";
  const labelCls = "mb-1 block text-[11px] font-medium text-[var(--text-secondary)]";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#192B41]/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <div className="text-xs font-medium text-[#015193] dark:text-[#87B9CF]">
              Power Plant Inventory · {mode === "create" ? "New Record (v1 GENESIS)" : `Edit Metadata (v${(plant?.currentVersion ?? 1) + 1})`}
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--text-primary)]">
              {mode === "create" ? "Add Power Plant Feature" : plant?.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plant editor"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {/* Section 1: Identity & Classification */}
            <section>
              <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-1.5 font-display text-xs font-bold text-[var(--text-primary)]">
                1. Identity &amp; Classification
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Facility Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Laguna Floating Solar Phase 1"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Plant Code</label>
                  <input
                    type="text"
                    value={plantCode}
                    onChange={(e) => setPlantCode(e.target.value)}
                    placeholder="e.g., LDB-SOL-001"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Technology / Fuel Type</label>
                  <select
                    value={technologyType}
                    onChange={(e) => setTechnologyType(e.target.value)}
                    className={inputCls}
                  >
                    {TECHNOLOGY_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Technology Sub-Type</label>
                  <input
                    type="text"
                    value={technologySubtype}
                    onChange={(e) => setTechnologySubtype(e.target.value)}
                    placeholder="e.g., Floating PV, Offshore Wind"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Project Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className={inputCls}
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Section 2: Capacity & Spatial Coordinates */}
            <section>
              <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-1.5 font-display text-xs font-bold text-[var(--text-primary)]">
                2. Capacity &amp; Spatial Coordinates
              </h3>
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className={labelCls}>Installed MW</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={capacityMw}
                    onChange={(e) => setCapacityMw(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Dependable MW</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={dependableMw}
                    onChange={(e) => setDependableMw(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Latitude *</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Longitude *</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              </div>
            </section>

            {/* Section 3: Location Hierarchy */}
            <section>
              <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-1.5 font-display text-xs font-bold text-[var(--text-primary)]">
                3. Location Hierarchy
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className={labelCls}>Island Group / Grid</label>
                  <select
                    value={islandGroup}
                    onChange={(e) => setIslandGroup(e.target.value)}
                    className={inputCls}
                  >
                    {ISLAND_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Region</label>
                  <input
                    type="text"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="e.g., Region IV-A"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Province</label>
                  <input
                    type="text"
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    placeholder="e.g., Laguna"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Municipality / City</label>
                  <input
                    type="text"
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Barangay</label>
                  <input
                    type="text"
                    value={barangay}
                    onChange={(e) => setBarangay(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Coordinate Source</label>
                  <input
                    type="text"
                    value={coordinateSource}
                    onChange={(e) => setCoordinateSource(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
            </section>

            {/* Section 4: Ownership, Operations & Regulatory Metadata */}
            <section>
              <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-1.5 font-display text-xs font-bold text-[var(--text-primary)]">
                4. Ownership, Operations &amp; Provenance
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Parent Developer</label>
                  <input
                    type="text"
                    value={parentDeveloper}
                    onChange={(e) => setParentDeveloper(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Operating SPV / Division</label>
                  <input
                    type="text"
                    value={operatingSpv}
                    onChange={(e) => setOperatingSpv(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Engine / Unit Model</label>
                  <input
                    type="text"
                    value={engineModel}
                    onChange={(e) => setEngineModel(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Operating Hours / Day</label>
                  <input
                    type="text"
                    value={operatingHours}
                    onChange={(e) => setOperatingHours(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Actual / Target COD</label>
                  <input
                    type="text"
                    value={cod}
                    onChange={(e) => setCod(e.target.value)}
                    placeholder="e.g., Q4 2027"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Contract / Market Type</label>
                  <input
                    type="text"
                    value={marketType}
                    onChange={(e) => setMarketType(e.target.value)}
                    placeholder="e.g., GEA-2, PSA, Merchant"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Permitting Framework</label>
                  <input
                    type="text"
                    value={permitting}
                    onChange={(e) => setPermitting(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Source Dataset</label>
                  <input
                    type="text"
                    value={sourceDataset}
                    onChange={(e) => setSourceDataset(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Source Sheet / Reference</label>
                  <input
                    type="text"
                    value={sourceSheet}
                    onChange={(e) => setSourceSheet(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
            </section>

            {/* Change Reason */}
            <section className="rounded-xl border border-[#015193]/35 bg-[#015193]/5 p-4 dark:border-[#87B9CF]/40 dark:bg-[#87B9CF]/10">
              <label className="mb-1 block text-xs font-semibold text-[#015193] dark:text-[#87B9CF]">
                Audit Change Reason *
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Updated installed capacity and developer per DOE Q3 registry"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
              />
            </section>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-6 py-3.5">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Logged as <strong className="text-[var(--text-primary)]">{adminEmail}</strong> with SHA-256 hash chaining
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#013F75] disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : mode === "create" ? (
                  <Plus className="h-3.5 w-3.5" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {mode === "create" ? "Create Power Plant" : "Save Metadata Revision"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
