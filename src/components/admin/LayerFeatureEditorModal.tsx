"use client";

import React, { useState } from "react";
import { X, Plus, Trash2, Loader2, Save } from "lucide-react";
import type { Geometry } from "geojson";
import type { LayerDefinition } from "@/lib/types";
import type { AdminLayerFeatureRecord } from "@/services/layerFeatureService";

interface MetadataFieldRow {
  id: string;
  key: string;
  type: "string" | "number" | "boolean";
  value: string;
}

interface LayerFeatureEditorModalProps {
  mode: "create" | "edit";
  layer: LayerDefinition;
  feature?: AdminLayerFeatureRecord | null;
  sampleKeys: string[];
  adminEmail: string;
  adminToken: string;
  onClose: () => void;
  onSaved: () => void;
}

function buildInitialRows(
  mode: "create" | "edit",
  feature: AdminLayerFeatureRecord | null | undefined,
  sampleKeys: string[]
): MetadataFieldRow[] {
  if (mode === "edit" && feature) {
    return Object.entries(feature.properties).map(([key, val], idx) => {
      const type: MetadataFieldRow["type"] =
        typeof val === "number"
          ? "number"
          : typeof val === "boolean"
          ? "boolean"
          : "string";
      return {
        id: `row-${idx}-${key}`,
        key,
        type,
        value: val === null || val === undefined ? "" : String(val),
      };
    });
  }

  const keys = sampleKeys.length > 0 ? sampleKeys.slice(0, 8) : ["name", "description", "region", "province"];
  if (!keys.includes("name")) keys.unshift("name");
  return keys.map((key, idx) => ({
    id: `new-${idx}-${key}`,
    key,
    type: key.toLowerCase().includes("mw") ? "number" : "string",
    value: "",
  }));
}

export function LayerFeatureEditorModal({
  mode,
  layer,
  feature,
  sampleKeys,
  adminEmail,
  adminToken,
  onClose,
  onSaved,
}: LayerFeatureEditorModalProps) {
  const [rows, setRows] = useState<MetadataFieldRow[]>(() =>
    buildInitialRows(mode, feature, sampleKeys)
  );
  const [newKey, setNewKey] = useState("");
  const [newType, setNewType] = useState<MetadataFieldRow["type"]>("string");
  const [newValue, setNewValue] = useState("");

  const isPointLayer =
    (mode === "edit" && feature?.geometry?.type === "Point") ||
    (mode === "create" && layer.geometryType === "point");

  const initialLng =
    feature?.geometry?.type === "Point"
      ? String(feature.geometry.coordinates[0])
      : feature?.centroid
      ? String(feature.centroid[0])
      : "121.25";
  const initialLat =
    feature?.geometry?.type === "Point"
      ? String(feature.geometry.coordinates[1])
      : feature?.centroid
      ? String(feature.centroid[1])
      : "14.37";

  const [longitude, setLongitude] = useState(initialLng);
  const [latitude, setLatitude] = useState(initialLat);
  const [boxRadiusDeg, setBoxRadiusDeg] = useState("0.04");
  const [useCustomGeoJson, setUseCustomGeoJson] = useState(false);
  const [rawGeometryJson, setRawGeometryJson] = useState(() =>
    feature?.geometry
      ? JSON.stringify(feature.geometry, null, 2)
      : JSON.stringify(
          {
            type: "Polygon",
            coordinates: [
              [
                [121.21, 14.41],
                [121.29, 14.41],
                [121.29, 14.33],
                [121.21, 14.33],
                [121.21, 14.41],
              ],
            ],
          },
          null,
          2
        )
  );
  const [editGeometry, setEditGeometry] = useState(mode === "create");

  const [reason, setReason] = useState(
    mode === "create" ? `Added new feature to ${layer.name}` : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRowChange = (id: string, patch: Partial<MetadataFieldRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleRemoveRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleAddField = () => {
    const trimmedKey = newKey.trim();
    if (!trimmedKey) return;
    if (rows.some((r) => r.key === trimmedKey)) {
      setError(`Metadata field "${trimmedKey}" already exists.`);
      return;
    }
    setError(null);
    setRows((prev) => [
      ...prev,
      {
        id: `added-${Date.now()}-${trimmedKey}`,
        key: trimmedKey,
        type: newType,
        value: newValue,
      },
    ]);
    setNewKey("");
    setNewValue("");
  };

  const buildPropertiesPayload = (): Record<string, unknown> => {
    const props: Record<string, unknown> = {};
    for (const r of rows) {
      const k = r.key.trim();
      if (!k) continue;
      if (r.type === "number") {
        const n = Number(r.value);
        props[k] = Number.isFinite(n) ? n : 0;
      } else if (r.type === "boolean") {
        props[k] = r.value.toLowerCase() === "true";
      } else {
        props[k] = r.value;
      }
    }
    return props;
  };

  const buildGeometryPayload = (): Geometry | undefined => {
    if (mode === "edit" && !editGeometry) return undefined;

    if (!isPointLayer && useCustomGeoJson) {
      return JSON.parse(rawGeometryJson) as Geometry;
    }

    const lng = Number(longitude);
    const lat = Number(latitude);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error("Longitude must be a valid number between -180 and 180.");
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new Error("Latitude must be a valid number between -90 and 90.");
    }

    if (isPointLayer) {
      return { type: "Point", coordinates: [lng, lat] };
    }

    // Create a clean bounding-box polygon around centroid when adding a polygon feature without raw GeoJSON
    const d = Math.max(0.005, Math.min(2, Number(boxRadiusDeg) || 0.04));
    return {
      type: "Polygon",
      coordinates: [
        [
          [Number((lng - d).toFixed(5)), Number((lat + d).toFixed(5))],
          [Number((lng + d).toFixed(5)), Number((lat + d).toFixed(5))],
          [Number((lng + d).toFixed(5)), Number((lat - d).toFixed(5))],
          [Number((lng - d).toFixed(5)), Number((lat - d).toFixed(5))],
          [Number((lng - d).toFixed(5)), Number((lat + d).toFixed(5))],
        ],
      ],
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!reason.trim()) {
      setError("Please enter a change reason for the audit log.");
      return;
    }

    let geometry: Geometry | undefined;
    try {
      geometry = buildGeometryPayload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid geometry format.");
      return;
    }

    const properties = buildPropertiesPayload();
    if (Object.keys(properties).length === 0) {
      setError("Please include at least one metadata field.");
      return;
    }

    setSaving(true);
    try {
      const url =
        mode === "create"
          ? `/api/admin/layers/${encodeURIComponent(layer.id)}/features`
          : `/api/admin/layers/${encodeURIComponent(layer.id)}/features/${encodeURIComponent(
              feature!.featureKey
            )}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          properties,
          ...(geometry !== undefined ? { geometry } : {}),
          changedBy: adminEmail,
          reason: reason.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to save feature.");
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save feature.");
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    "w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#192B41]/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <div className="text-xs font-medium text-[#015193] dark:text-[#87B9CF]">
              {layer.name} · {mode === "create" ? "Add New Feature" : feature?.featureKey}
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--text-primary)]">
              {mode === "create"
                ? `Create Feature in ${layer.name}`
                : `Modify Metadata — ${feature?.displayName}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feature editor"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* Metadata Properties Table */}
            <section>
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="font-display text-xs font-bold text-[var(--text-primary)]">
                  Metadata Properties ({rows.length})
                </h3>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Edit values, remove keys, or append new attributes below
                </span>
              </div>

              <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[11px] font-semibold text-[var(--text-secondary)]">
                      <th className="w-[30%] px-3 py-2">Attribute Key</th>
                      <th className="w-[16%] px-2 py-2">Type</th>
                      <th className="px-2 py-2">Value</th>
                      <th className="w-10 px-2 py-2 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {rows.map((row) => (
                      <tr key={row.id} className="bg-[var(--bg-primary)]">
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={row.key}
                            onChange={(e) => handleRowChange(row.id, { key: e.target.value })}
                            className={`${inputCls} font-mono`}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={row.type}
                            onChange={(e) =>
                              handleRowChange(row.id, {
                                type: e.target.value as MetadataFieldRow["type"],
                              })
                            }
                            className={inputCls}
                          >
                            <option value="string">Text</option>
                            <option value="number">Number</option>
                            <option value="boolean">Boolean</option>
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          {row.type === "boolean" ? (
                            <select
                              value={row.value === "true" ? "true" : "false"}
                              onChange={(e) => handleRowChange(row.id, { value: e.target.value })}
                              className={inputCls}
                            >
                              <option value="true">true</option>
                              <option value="false">false</option>
                            </select>
                          ) : (
                            <input
                              type={row.type === "number" ? "number" : "text"}
                              step="any"
                              value={row.value}
                              onChange={(e) => handleRowChange(row.id, { value: e.target.value })}
                              className={`${inputCls} ${row.type === "number" ? "font-mono tabular-nums" : ""}`}
                            />
                          )}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.id)}
                            title={`Remove "${row.key}" attribute`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Add New Metadata Field Row */}
              <div className="mt-3 grid gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 sm:grid-cols-12">
                <input
                  type="text"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  placeholder="New field key (e.g., safeguardNote)"
                  className={`${inputCls} bg-[var(--bg-primary)] font-mono sm:col-span-4`}
                />
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as MetadataFieldRow["type"])}
                  className={`${inputCls} bg-[var(--bg-primary)] sm:col-span-2`}
                >
                  <option value="string">Text</option>
                  <option value="number">Number</option>
                  <option value="boolean">Boolean</option>
                </select>
                <input
                  type="text"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  placeholder="Attribute value"
                  className={`${inputCls} bg-[var(--bg-primary)] sm:col-span-4`}
                />
                <button
                  type="button"
                  onClick={handleAddField}
                  disabled={!newKey.trim()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#015193] px-3 py-1.5 text-xs font-semibold text-[#015193] transition hover:bg-[#015193] hover:text-white disabled:opacity-40 sm:col-span-2 dark:border-[#87B9CF] dark:text-[#87B9CF]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Field
                </button>
              </div>
            </section>

            {/* Spatial Geometry Section */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-xs font-bold text-[var(--text-primary)]">
                    Spatial Geometry ({isPointLayer ? "Point" : feature?.geometry?.type || "Polygon"})
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {mode === "create"
                      ? "Specify where this feature should render on the Horizon map."
                      : "Optionally reposition coordinates or update geometry."}
                  </p>
                </div>
                {mode === "edit" && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={editGeometry}
                      onChange={(e) => setEditGeometry(e.target.checked)}
                      className="rounded border-[var(--border-subtle)] accent-[#015193]"
                    />
                    Modify Geometry
                  </label>
                )}
              </div>

              {editGeometry && (
                <div className="mt-3 space-y-3">
                  {!isPointLayer && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setUseCustomGeoJson(false)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          !useCustomGeoJson
                            ? "bg-[#015193] text-white"
                            : "bg-[var(--bg-primary)] text-[var(--text-secondary)]"
                        }`}
                      >
                        Center &amp; Bounding Box
                      </button>
                      <button
                        type="button"
                        onClick={() => setUseCustomGeoJson(true)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          useCustomGeoJson
                            ? "bg-[#015193] text-white"
                            : "bg-[var(--bg-primary)] text-[var(--text-secondary)]"
                        }`}
                      >
                        Raw GeoJSON Geometry
                      </button>
                    </div>
                  )}

                  {isPointLayer || !useCustomGeoJson ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                          Latitude
                        </label>
                        <input
                          type="number"
                          step="0.000001"
                          value={latitude}
                          onChange={(e) => setLatitude(e.target.value)}
                          className={`${inputCls} bg-[var(--bg-primary)] font-mono tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                          Longitude
                        </label>
                        <input
                          type="number"
                          step="0.000001"
                          value={longitude}
                          onChange={(e) => setLongitude(e.target.value)}
                          className={`${inputCls} bg-[var(--bg-primary)] font-mono tabular-nums`}
                        />
                      </div>
                      {!isPointLayer && (
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                            Half-Width (degrees)
                          </label>
                          <input
                            type="number"
                            step="0.005"
                            min="0.005"
                            max="2"
                            value={boxRadiusDeg}
                            onChange={(e) => setBoxRadiusDeg(e.target.value)}
                            className={`${inputCls} bg-[var(--bg-primary)] font-mono tabular-nums`}
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <textarea
                      rows={6}
                      value={rawGeometryJson}
                      onChange={(e) => setRawGeometryJson(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    />
                  )}
                </div>
              )}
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
                placeholder="e.g., Corrected safeguard guidance and zone classification per DENR circular"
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
              Changes persist in SQLite and sync immediately to Horizon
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
                {mode === "create" ? "Add Feature" : "Save Metadata Changes"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
