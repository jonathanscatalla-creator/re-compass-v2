"use client";

import React, { useEffect, useState } from "react";
import { X, ArrowUpRight, MapPin, Shield, Zap, Trees, AlertTriangle, HelpCircle, History, Flag, Layers } from "lucide-react";
import type { SensitivityAssessment } from "@/lib/spatial/sensitivityClassifier";

export interface FeatureInfoTag {
  label: string;
  title: string;
  explanation: string;
  tone?: "teal" | "amber" | "red" | "indigo" | "emerald" | "slate";
}

export interface SelectedMapFeature {
  kind: "power_plant" | "doe_re" | "re_project" | "wdpa" | "substation";
  layerId?: string;
  layerName?: string;
  featureKey?: string;
  plantId?: string;
  currentVersion?: number;
  title: string;
  subtitle: string;
  badge: string;
  badgeColor: string;
  coordinates: [number, number];
  sensitivity?: SensitivityAssessment;
  tags?: FeatureInfoTag[];
  metrics: { label: string; value: string }[];
  details: { label: string; value: string }[];
  note?: string;
  sourceFooter?: string;
  isSimulated?: boolean;
  dossierSourceId?: string;
}

interface FeatureInfoCardProps {
  feature: SelectedMapFeature;
  overlappingFeatures?: SelectedMapFeature[];
  onSelectFeature?: (feature: SelectedMapFeature) => void;
  onClose: () => void;
  onZoomTo: (lng: number, lat: number) => void;
  onOpenDossier?: (dossierId: string) => void;
  onOpenRevisionHistory?: (plantId: string) => void;
  onReportIssue?: (feature: SelectedMapFeature) => void;
}

const TAG_TONE_CLASSES: Record<NonNullable<FeatureInfoTag["tone"]>, string> = {
  teal: "border-[#015193]/35 bg-[#015193]/10 text-[#015193] dark:border-[#87B9CF]/40 dark:bg-[#87B9CF]/20 dark:text-[#7DD3DC]",
  amber: "border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-300",
  red: "border-red-600/35 bg-red-600/10 text-red-700 dark:text-red-300",
  indigo: "border-indigo-500/35 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300",
  emerald: "border-emerald-600/35 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300",
  slate: "border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]",
};

export function FeatureInfoCard({
  feature,
  overlappingFeatures = [],
  onSelectFeature,
  onClose,
  onZoomTo,
  onOpenDossier,
  onOpenRevisionHistory,
  onReportIssue,
}: FeatureInfoCardProps) {
  const [activeTag, setActiveTag] = useState<FeatureInfoTag | null>(null);

  useEffect(() => {
    setActiveTag(null);
  }, [feature.layerId, feature.featureKey, feature.title]);

  const Icon =
    feature.kind === "wdpa"
      ? Trees
      : feature.kind === "re_project"
      ? Shield
      : Zap;

  return (
    <aside
      aria-label="Selected Feature Info Card"
      className="absolute right-3 top-3 z-30 flex max-h-[78vh] w-92 max-w-[92vw] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/97 shadow-2xl backdrop-blur"
    >
      <div className="rei-spectrum-bar h-[3px] w-full shrink-0" aria-hidden="true" />
      {/* Card Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white"
              style={{ backgroundColor: feature.badgeColor }}
            >
              <Icon className="h-2.5 w-2.5" />
              {feature.badge}
            </span>
            {feature.isSimulated ? (
              <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                Simulated (Sim)
              </span>
            ) : (
              <span className="rounded-full border border-emerald-600/30 bg-emerald-600/12 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Official Baseline
              </span>
            )}
          </div>
          <h3 className="mt-1.5 font-display text-sm font-bold leading-snug text-[var(--text-primary)]">
            {feature.title}
          </h3>
          {feature.subtitle && (
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{feature.subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close feature info card"
          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
        {/* Multi-Hit Overlapping Feature Switcher */}
        {overlappingFeatures.length > 1 && onSelectFeature && (
          <div className="rounded-xl border border-[#015193]/25 bg-[var(--bg-secondary)] p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              <Layers className="h-3 w-3 text-[#015193] dark:text-[#87B9CF]" />
              Overlapping at Clicked Point ({overlappingFeatures.length})
            </div>
            <div className="mt-1.5 flex flex-col gap-1">
              {overlappingFeatures.map((item, idx) => {
                const isActive =
                  item.layerId === feature.layerId &&
                  item.featureKey === feature.featureKey &&
                  item.title === feature.title;
                return (
                  <button
                    key={`${item.layerId || "layer"}-${item.featureKey || idx}`}
                    type="button"
                    onClick={() => onSelectFeature(item)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                      isActive
                        ? "border-[#015193] bg-[#E5F0F6] text-[#015193] dark:border-[#87B9CF] dark:bg-[#1E344D] dark:text-[#FDF8F0]"
                        : "border-transparent bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-subtle)]"
                    }`}
                  >
                    <span className="truncate text-[11px] font-semibold">{item.title}</span>
                    <span
                      className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase text-white"
                      style={{ backgroundColor: item.badgeColor }}
                    >
                      {item.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Clickable Explanatory Tags */}
        {feature.tags && feature.tags.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {feature.tags.map((tag, idx) => {
                const isSelected = activeTag?.label === tag.label;
                const toneCls = TAG_TONE_CLASSES[tag.tone || "slate"];
                return (
                  <button
                    key={`${tag.label}-${idx}`}
                    type="button"
                    onClick={() => setActiveTag(isSelected ? null : tag)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition hover:opacity-90 ${toneCls} ${
                      isSelected ? "ring-2 ring-[#015193]/60" : ""
                    }`}
                  >
                    {tag.label}
                    <HelpCircle className="h-2.5 w-2.5 opacity-75" />
                  </button>
                );
              })}
            </div>

            {/* Temporary Explanatory Pop-up Card when a tag is clicked */}
            {activeTag && (
              <div
                role="dialog"
                aria-label={activeTag.title}
                className="relative rounded-xl border border-[#015193]/45 bg-[var(--bg-primary)] p-3 shadow-lg ring-1 ring-[#015193]/20"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display text-xs font-bold text-[#015193] dark:text-[#87B9CF]">
                    {activeTag.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTag(null)}
                    aria-label="Dismiss explanation"
                    className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {activeTag.explanation}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Sensitive Area Proximity & Criticality Tier Tag */}
        {feature.sensitivity && (
          <div
            className="space-y-2 rounded-xl border p-3"
            style={{
              borderColor: `${feature.sensitivity.tierColor}55`,
              backgroundColor: `${feature.sensitivity.tierColor}14`,
            }}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"
                style={{ backgroundColor: feature.sensitivity.tierColor }}
              >
                {feature.sensitivity.tier}
              </span>
              <span className="rounded-md bg-[var(--bg-primary)]/90 px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                {feature.sensitivity.proximityLabel}
              </span>
            </div>

            <p className="text-[11px] leading-relaxed text-[var(--text-primary)]">
              {feature.sensitivity.pathwaySummary}
            </p>

            {feature.sensitivity.governanceCaveat && (
              <div className="flex items-start gap-1.5 rounded-lg bg-[var(--bg-primary)]/85 p-2 text-[10px] leading-relaxed text-[var(--text-secondary)]">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
                <span>
                  <strong className="text-[var(--text-primary)]">Governance Note:</strong>{" "}
                  {feature.sensitivity.governanceCaveat}
                </span>
              </div>
            )}

            {feature.sensitivity.matches.length > 0 && (
              <div className="space-y-1 border-t border-[var(--border-subtle)]/60 pt-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Sensitive Area Overlaps ({feature.sensitivity.matches.length})
                </div>
                {feature.sensitivity.matches.slice(0, 4).map((m, idx) => (
                  <div
                    key={`${m.layerId}-${idx}`}
                    className="flex items-center justify-between gap-2 text-[10px]"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {m.featureName}
                    </span>
                    <span className="shrink-0 font-semibold text-[var(--text-secondary)]">
                      {m.relation === "inside" ? "Inside" : `${m.distanceKm} km`}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <p className="border-t border-[var(--border-subtle)]/50 pt-1.5 text-[10px] italic text-[var(--text-secondary)]">
              Indicative upstream sensitivity classification only — does not replace statutory DENR ECC, PAMB clearance, or NCIP Living Consent.
            </p>
          </div>
        )}

        {feature.metrics.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {feature.metrics.map((m, i) => (
              <div
                key={i}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5"
              >
                <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                  {m.label}
                </div>
                <div className="mt-0.5 font-display text-sm font-bold text-[var(--text-primary)]">
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        )}

        <dl className="space-y-1.5">
          {feature.details
            .filter((d) => d.value)
            .map((d, i) => (
              <div
                key={i}
                className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)]/60 pb-1.5 last:border-none"
              >
                <dt className="shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
                  {d.label}
                </dt>
                <dd className="text-right text-[11px] font-semibold text-[var(--text-primary)]">
                  {d.value}
                </dd>
              </div>
            ))}
        </dl>

        {feature.note && (
          <p className="rounded-xl bg-[var(--bg-secondary)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            {feature.note}
          </p>
        )}

        {feature.sourceFooter && (
          <p className="text-[10px] text-[var(--text-secondary)]">{feature.sourceFooter}</p>
        )}
      </div>

      {/* Footer Actions */}
      <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onZoomTo(feature.coordinates[0], feature.coordinates[1])}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[#015193]"
          >
            <MapPin className="h-3 w-3 text-[#015193]" /> Zoom In
          </button>

          {feature.plantId && onOpenRevisionHistory && (
            <button
              type="button"
              onClick={() => onOpenRevisionHistory(feature.plantId!)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#015193] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#013F75]"
            >
              <History className="h-3 w-3" />
              Revision History{feature.currentVersion ? ` (v${feature.currentVersion})` : ""}
            </button>
          )}

          {feature.dossierSourceId && onOpenDossier && (
            <button
              type="button"
              onClick={() => onOpenDossier(feature.dossierSourceId!)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#015193] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#013F75]"
            >
              Open Dossier <ArrowUpRight className="h-3 w-3" />
            </button>
          )}
        </div>

        {onReportIssue && (
          <button
            type="button"
            onClick={() => onReportIssue(feature)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-300"
          >
            <Flag className="h-3 w-3" />
            Report Inaccurate or Missing Info
          </button>
        )}
      </div>
    </aside>
  );
}
