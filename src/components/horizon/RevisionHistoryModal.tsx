"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  ShieldCheck,
  ShieldAlert,
  History,
  Pencil,
  Loader2,
  Copy,
  Check,
  ArrowRight,
  Link2,
} from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import type {
  AuditChainVerification,
  RevisionWithDiff,
} from "@/services/plantAuditService";
import type { PowerPlantRow } from "@/db/schema";

interface RevisionHistoryModalProps {
  plantId: string;
  defaultChangedBy: string;
  isAdmin?: boolean;
  adminToken?: string | null;
  onClose: () => void;
  onPlantUpdated: (updatedPlant: PowerPlantRow) => void;
}

export function RevisionHistoryModal({
  plantId,
  defaultChangedBy,
  isAdmin = false,
  adminToken = null,
  onClose,
  onPlantUpdated,
}: RevisionHistoryModalProps) {
  const { getAuthHeaders } = useAppState();
  const [tab, setTab] = useState<"history" | "edit">("history");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [plant, setPlant] = useState<PowerPlantRow | null>(null);
  const [verification, setVerification] = useState<AuditChainVerification | null>(null);
  const [history, setHistory] = useState<RevisionWithDiff[]>([]);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  // Edit form state
  const [name, setName] = useState("");
  const [technologyType, setTechnologyType] = useState("");
  const [capacityMw, setCapacityMw] = useState("");
  const [dependableMw, setDependableMw] = useState("");
  const [status, setStatus] = useState("");
  const [province, setProvince] = useState("");
  const [region, setRegion] = useState("");
  const [operatingSpv, setOperatingSpv] = useState("");
  const [parentDeveloper, setParentDeveloper] = useState("");
  const [changedBy, setChangedBy] = useState(defaultChangedBy || "ground_truth_verifier");
  const [changeReason, setChangeReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const populateForm = (p: PowerPlantRow) => {
    setName(p.name);
    setTechnologyType(p.technologyType);
    setCapacityMw(String(p.capacityMw));
    setDependableMw(String(p.dependableMw));
    setStatus(p.status);
    setProvince(p.province);
    setRegion(p.region);
    setOperatingSpv(p.operatingSpv);
    setParentDeveloper(p.parentDeveloper);
  };

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/plants/${plantId}/history`, {
          headers: getAuthHeaders(),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load revision history.");
        if (!active) return;
        setPlant(data.plant);
        setVerification(data.verification);
        setHistory(data.history || []);
        populateForm(data.plant);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load audit log.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [plantId, getAuthHeaders]);

  const handleCopyHash = (hash: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHash(hash);
    setTimeout(() => setCopiedHash(null), 1500);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeReason.trim()) {
      setSaveError("Please enter a brief change reason for the cryptographic audit log.");
      return;
    }
    if (!isAdmin || !adminToken) {
      setSaveError("Administrator sign-in is required to modify power plant metadata.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch(`/api/plants/${plantId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          updatedData: {
            name: name.trim(),
            technologyType: technologyType.trim(),
            capacityMw: Number(capacityMw) || 0,
            dependableMw: Number(dependableMw) || 0,
            status: status.trim(),
            province: province.trim(),
            region: region.trim(),
            operatingSpv: operatingSpv.trim(),
            parentDeveloper: parentDeveloper.trim(),
          },
          changedBy: changedBy.trim() || "ground_truth_verifier",
          reason: changeReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save revision.");

      setPlant(data.plant);
      setVerification(data.verification);
      setHistory(data.history || []);
      populateForm(data.plant);
      setChangeReason("");
      setTab("history");
      onPlantUpdated(data.plant);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save revision.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#192B41]/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#015193] dark:text-[#87B9CF]">
                <History className="h-3.5 w-3.5" /> Revision History &amp; Integrity
              </span>

              {verification && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    verification.isValid
                      ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-red-600/15 text-red-700 dark:text-red-300"
                  }`}
                >
                  {verification.isValid ? (
                    <>
                      <ShieldCheck className="h-3 w-3" /> Verified Chain ({verification.totalRevisions}{" "}
                      {verification.totalRevisions === 1 ? "version" : "versions"})
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3 w-3" /> Integrity Warning (Broken at v
                      {verification.brokenAtVersion})
                    </>
                  )}
                </span>
              )}
            </div>
            <h2 className="mt-1 truncate font-display text-lg font-bold text-[var(--text-primary)]">
              {plant?.name || "Loading Power Plant…"}
            </h2>
            {verification && !verification.isValid && verification.reason && (
              <p className="mt-1 rounded-lg bg-red-600/10 px-2.5 py-1 text-[11px] font-medium text-red-700 dark:text-red-300">
                {verification.reason}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close revision history modal"
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-5 py-2">
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "history"
                ? "bg-[#015193] text-white"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <History className="h-3.5 w-3.5" /> Audit Timeline ({history.length})
          </button>
          {isAdmin && adminToken ? (
            <button
              type="button"
              onClick={() => setTab("edit")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === "edit"
                  ? "bg-[#015193] text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit Metadata
            </button>
          ) : (
            <span className="ml-auto text-[11px] text-[var(--text-secondary)]">
              Read-only · Sign in as Administrator to modify metadata
            </span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[#015193]" /> Verifying SHA-256 hash chain…
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-4 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : tab === "history" ? (
            <div className="space-y-3">
              {history.map((rev) => (
                <div
                  key={rev.revisionId}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[#015193] px-2 py-0.5 font-display text-[11px] font-bold text-white">
                        v{rev.versionNumber}
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {rev.changedBy}
                      </span>
                      {rev.previousHash === "GENESIS" && (
                        <span className="rounded bg-emerald-600/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          GENESIS
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                      {new Date(rev.timestamp).toLocaleString()}
                    </span>
                  </div>

                  <p className="text-[11px] leading-relaxed text-[var(--text-primary)]">
                    <strong>Reason:</strong> {rev.changeReason}
                  </p>

                  {/* Field-by-field Diffs */}
                  {rev.diffs.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Changed Fields ({rev.diffs.length})
                      </div>
                      {rev.diffs.map((d) => (
                        <div key={d.field} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-semibold text-[var(--text-primary)]">{d.label}:</span>
                          <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-red-700 line-through dark:text-red-300">
                            {String(d.before ?? "—")}
                          </span>
                          <ArrowRight className="h-3 w-3 text-[var(--text-secondary)]" />
                          <span className="rounded bg-emerald-600/12 px-1.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                            {String(d.after ?? "—")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* SHA-256 Hash Chain Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2 font-mono text-[10px] text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <Link2 className="h-3 w-3 text-[#015193]" />
                      SHA-256: <strong className="text-[var(--text-primary)]">{rev.currentHash.slice(0, 16)}…</strong>
                      <button
                        type="button"
                        onClick={() => handleCopyHash(rev.currentHash)}
                        title="Copy full SHA-256 hash"
                        className="ml-1 rounded p-0.5 hover:bg-[var(--bg-tertiary)]"
                      >
                        {copiedHash === rev.currentHash ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </span>
                    <span>
                      Prev:{" "}
                      {rev.previousHash === "GENESIS"
                        ? "GENESIS"
                        : `${rev.previousHash.slice(0, 12)}…`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Facility Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Technology / Fuel Type
                  </label>
                  <select
                    value={technologyType}
                    onChange={(e) => setTechnologyType(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  >
                    {["Solar", "Wind", "Hydro", "Geothermal", "Biomass", "Coal", "Natural Gas", "Oil-Based", "Oil-Based (SPUG)"].map(
                      (t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  >
                    {["Operational", "Under Construction", "Committed", "Permitted", "Indicative", "Proposed", "Standby"].map(
                      (s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Installed Capacity (MW)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={capacityMw}
                    onChange={(e) => setCapacityMw(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Dependable Capacity (MW)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={dependableMw}
                    onChange={(e) => setDependableMw(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Province
                  </label>
                  <input
                    type="text"
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Region
                  </label>
                  <input
                    type="text"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Operating SPV / Division
                  </label>
                  <input
                    type="text"
                    value={operatingSpv}
                    onChange={(e) => setOperatingSpv(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Parent Developer
                  </label>
                  <input
                    type="text"
                    value={parentDeveloper}
                    onChange={(e) => setParentDeveloper(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">
                    Changed By (Verifier / Role)
                  </label>
                  <input
                    type="text"
                    required
                    value={changedBy}
                    onChange={(e) => setChangedBy(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-[#015193] dark:text-[#87B9CF]">
                    Change Reason (Required for SHA-256 Audit Log) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Updated installed MW per DOE Mar 2026 LoEPP verification"
                    value={changeReason}
                    onChange={(e) => setChangeReason(e.target.value)}
                    className="w-full rounded-lg border border-[#015193]/45 bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>
              </div>

              {saveError && (
                <p className="rounded-lg bg-red-500/10 px-3 py-2 text-red-700 dark:text-red-300">
                  {saveError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTab("history")}
                  className="rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 font-semibold text-white transition hover:bg-[#013F75] disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Append Hashed Revision (v{(plant?.currentVersion ?? 1) + 1})
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
