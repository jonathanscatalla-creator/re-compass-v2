"use client";

import React from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  X,
  ArrowUpRight,
  Shield,
  Download,
} from "lucide-react";
import type { AccessUser, ScreeningResult } from "@/lib/types";

interface ScreeningPanelProps {
  result: ScreeningResult;
  user: AccessUser | null;
  onClose: () => void;
  onSendToNotebook: (result: ScreeningResult) => void;
}

export function ScreeningPanel({
  result,
  user,
  onClose,
  onSendToNotebook,
}: ScreeningPanelProps) {
  const verdictStyles =
    result.verdict === "NO-GO"
      ? {
          bg: "bg-red-600/12 border-red-600/40 text-red-700 dark:text-red-300",
          icon: AlertOctagon,
        }
      : result.verdict === "CONDITIONAL / HIGH-RISK"
      ? {
          bg: "bg-amber-500/15 border-amber-500/45 text-amber-800 dark:text-amber-300",
          icon: AlertTriangle,
        }
      : {
          bg: "bg-emerald-600/12 border-emerald-600/40 text-emerald-800 dark:text-emerald-300",
          icon: CheckCircle2,
        };

  const VerdictIcon = verdictStyles.icon;

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `re-compass-screening-${result.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="absolute bottom-3 right-3 z-20 flex max-h-[78vh] w-96 max-w-[92vw] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/97 shadow-2xl backdrop-blur">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#006D77] dark:text-[#1496A3]">
            Upstream Safeguards Screening
          </p>
          <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
            {result.corridorName ? `${result.corridorName} Corridor` : "Philippines Site Screening"}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {/* Verdict Banner */}
        <div className={`rounded-xl border p-3 ${verdictStyles.bg}`}>
          <div className="flex items-center gap-2 font-display text-sm font-bold">
            <VerdictIcon className="h-4 w-4 shrink-0" />
            {result.verdict}
          </div>
          <p className="mt-1.5 text-xs leading-relaxed opacity-95">{result.summaryHeadline}</p>
        </div>

        {/* Geometry Metrics */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
              {result.geometryType === "Polygon" ? "Footprint Area" : "Site Type"}
            </div>
            <div className="mt-0.5 font-display text-base font-bold text-[var(--text-primary)]">
              {result.geometryType === "Polygon" ? `${result.areaHa.toLocaleString()} ha` : "Point Pin"}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
              Centroid (Lng, Lat)
            </div>
            <div className="mt-0.5 font-mono text-xs font-semibold text-[var(--text-primary)]">
              {result.centroid[0].toFixed(3)}, {result.centroid[1].toFixed(3)}
            </div>
          </div>
        </div>

        {/* Overlap Findings */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Detected Baseline Overlaps ({result.findings.length})
          </div>

          {result.findings.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs text-[var(--text-secondary)]">
              No intersections detected with loaded E-NIPAS, KBA, MPA, CADT/CALT, 15-km municipal waters, shoreline
              buffer, or prime agricultural layers.
            </div>
          ) : (
            result.findings.map((f, idx) => (
              <div
                key={`${f.layerId}-${idx}`}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-[var(--text-primary)]">{f.featureName}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      f.sensitivity === "no_go"
                        ? "bg-red-600/15 text-red-700 dark:text-red-300"
                        : "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    {f.sensitivity === "no_go" ? "NO-GO" : "CONDITIONAL"}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                  <span>{f.layerName}</span>
                  {result.geometryType === "Polygon" && f.overlapHa > 0 && (
                    <span className="font-semibold text-[#006D77] dark:text-[#1496A3]">
                      • {f.overlapHa} ha ({f.overlapPct}%)
                    </span>
                  )}
                  {f.maskedByCommunityShield && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-purple-600/15 px-1.5 py-0.5 text-[10px] font-medium text-purple-700 dark:text-purple-300">
                      <Shield className="h-2.5 w-2.5" /> 1km Shield
                    </span>
                  )}
                </div>
                <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">{f.safeguardGuidance}</p>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-3">
        {user?.canExportClupScreening ? (
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#006D77]"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
        ) : (
          <span className="text-[11px] text-[var(--text-secondary)]">Turf.js real-time math</span>
        )}
        <button
          type="button"
          onClick={() => onSendToNotebook(result)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#006D77] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#00565E]"
        >
          Analyze with Aura <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
