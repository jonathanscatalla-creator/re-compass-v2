"use client";

import React, { useMemo, useState } from "react";
import {
  FileText,
  BarChart3,
  Table2,
  GitBranch,
  Loader2,
  Download,
  Copy,
  Check,
  Wand2,
  Trash2,
  SlidersHorizontal,
  X,
  Sparkles,
} from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import { sanitizeSvg } from "@/lib/gemini/svgSanitizer";
import type {
  StudioArtifact,
  StudioCustomizationOptions,
  StudioDetailLevel,
  StudioOutputType,
  SupportedLanguage,
} from "@/lib/types";

const STUDIO_TOOLS: {
  type: StudioOutputType;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  promptPlaceholder: string;
  suggestions: string[];
}[] = [
  {
    type: "summary",
    label: "Summary / Report",
    desc: "Structured safeguards report",
    icon: FileText,
    promptPlaceholder:
      "e.g. Create a briefing on floating solar permitting rules, municipal fishery overlaps, and LGU consultations…",
    suggestions: [
      "Summarize mandatory NO-GO restrictions and conditional safeguard triggers",
      "Highlight upstream FPIC / Living Consent & LGU prior consultation steps",
      "Focus on community benefit-sharing and livelihood protections",
    ],
  },
  {
    type: "infographic",
    label: "Infographic",
    desc: "Visual key stats & pillars",
    icon: BarChart3,
    promptPlaceholder:
      "e.g. Visualize buffer distances, coastal fishery zones, and permitting milestones for local stakeholders…",
    suggestions: [
      "Contrast statutory NO-GO boundaries vs. conditional zones",
      "Highlight key quantitative thresholds (15 km waters, ER 1-94, EVOSS days)",
      "Visual guide for community & fisherfolk assemblies",
    ],
  },
  {
    type: "table",
    label: "Table",
    desc: "Regulatory compliance matrix",
    icon: Table2,
    promptPlaceholder:
      "e.g. Compare lead agencies, legal triggers, required consents, and permitting sequence across selected sources…",
    suggestions: [
      "Agency-by-agency permitting sequence & EVOSS timeframes",
      "Ecological vs. tenurial safeguard triggers and exemptions",
      "Compare developer obligations vs. LGU & community rights",
    ],
  },
  {
    type: "graphic",
    label: "Graphic",
    desc: "SVG governance diagram",
    icon: GitBranch,
    promptPlaceholder:
      "e.g. Show the step-by-step approval workflow between DOE, DENR/EMB, PAMB, NCIP, and host LGUs…",
    suggestions: [
      "Flowchart from site screening through Living Consent & EVOSS",
      "Agency jurisdiction & consent interaction map",
      "Spatial zone decision tree (GO / Conditional / NO-GO)",
    ],
  },
];

const LANGUAGE_CHOICES: { value: SupportedLanguage; label: string }[] = [
  { value: "en", label: "English" },
  { value: "tl", label: "Tagalog / Taglish" },
  { value: "ceb", label: "Cebuano" },
  { value: "ilo", label: "Ilocano" },
  { value: "hil", label: "Hiligaynon" },
];

const REPORT_FORMATS: {
  value: NonNullable<StudioCustomizationOptions["reportFormat"]>;
  label: string;
  desc: string;
}[] = [
  { value: "briefing_doc", label: "Briefing Doc", desc: "Balanced policy & safeguards overview" },
  { value: "executive_summary", label: "Executive Summary", desc: "High-level leadership synthesis" },
  { value: "community_lgu_brief", label: "Community & LGU Brief", desc: "Accessible public & council guide" },
  { value: "study_guide", label: "Study Guide", desc: "Key terms, triggers & concepts" },
  { value: "permitting_audit", label: "Risk & Permit Audit", desc: "NO-GO & conditional blockers" },
];

const INFOGRAPHIC_THEME_CLASSES: Record<
  NonNullable<StudioCustomizationOptions["infographicTheme"]>,
  { statCard: string; statValue: string }
> = {
  ecological_teal: {
    statCard: "border-[#015193]/25 bg-[#E5F0F6] dark:border-[#87B9CF]/30 dark:bg-[#1E344D]",
    statValue: "text-[#015193] dark:text-[#87B9CF]",
  },
  editorial_slate: {
    statCard: "border-[#192B41]/25 bg-[#192B41]/6 dark:border-[#87B9CF]/25 dark:bg-[#1E344D]/70",
    statValue: "text-[#192B41] dark:text-[#FDF8F0]",
  },
  field_amber: {
    statCard: "border-[#A67A41]/35 bg-[#A67A41]/10",
    statValue: "text-[#A67A41] dark:text-[#F39C4B]",
  },
};

function createDefaultCustomization(
  type: StudioOutputType,
  language: SupportedLanguage
): StudioCustomizationOptions {
  const base: StudioCustomizationOptions = {
    language,
    detailLevel: "standard",
    focusTopic: "",
  };
  if (type === "summary") {
    return { ...base, reportFormat: "briefing_doc", structureStyle: "sections_bullets" };
  }
  if (type === "infographic") {
    return {
      ...base,
      infographicLayout: "bento_cards",
      infographicTheme: "ecological_teal",
      infographicFocus: "thresholds_metrics",
    };
  }
  if (type === "table") {
    return {
      ...base,
      tablePreset: "compliance_matrix",
      includeCitationColumn: true,
      customColumns: "",
    };
  }
  return {
    ...base,
    diagramType: "permitting_flowchart",
    diagramComplexity: "overview",
    diagramPalette: "ecological_teal",
  };
}

export function StudioPane() {
  const {
    sources,
    selectedSourceIds,
    lens,
    language,
    studioArtifacts: artifacts,
    setStudioArtifacts: setArtifacts,
    activeStudioArtifactId: activeArtifactId,
    setActiveStudioArtifactId: setActiveArtifactId,
  } = useAppState();
  const activeSources = useMemo(
    () => sources.filter((s) => selectedSourceIds.includes(s.id)),
    [sources, selectedSourceIds]
  );

  const [generatingType, setGeneratingType] = useState<StudioOutputType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Per-tool NotebookLM-style customization modal state
  const [customizingTool, setCustomizingTool] = useState<StudioOutputType | null>(null);
  const [draftConfig, setDraftConfig] = useState<StudioCustomizationOptions>(() =>
    createDefaultCustomization("summary", language)
  );

  const activeArtifact = artifacts.find((a) => a.id === activeArtifactId) || artifacts[0] || null;
  const activeToolDef = STUDIO_TOOLS.find((t) => t.type === customizingTool) || null;
  const safeSvgCode = useMemo(
    () => (activeArtifact?.type === "graphic" ? sanitizeSvg(activeArtifact.svgCode) : undefined),
    [activeArtifact]
  );

  const openCustomizeModal = (
    type: StudioOutputType,
    presetConfig?: StudioCustomizationOptions
  ) => {
    if (activeSources.length === 0 || generatingType) return;
    setError(null);
    setDraftConfig(presetConfig ? { ...presetConfig } : createDefaultCustomization(type, language));
    setCustomizingTool(type);
  };

  const handleGenerate = async (type: StudioOutputType, customization: StudioCustomizationOptions) => {
    if (activeSources.length === 0 || generatingType) return;
    setCustomizingTool(null);
    setGeneratingType(type);
    setError(null);
    try {
      const res = await fetch("/api/aura/studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          sources: activeSources,
          lens,
          language: customization.language || language,
          customTopic: customization.focusTopic || "",
          customization,
        }),
      });
      const rawBody = await res.text();
      let data: { artifact?: StudioArtifact; error?: string } = {};
      try {
        data = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        data = { error: rawBody.slice(0, 300) || `Server returned HTTP ${res.status}.` };
      }
      if (!res.ok || !data.artifact) {
        throw new Error(data.error || `Studio generation failed (HTTP ${res.status}).`);
      }
      const art = data.artifact;
      setArtifacts((prev) => [art, ...prev]);
      setActiveArtifactId(art.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate Studio output.");
    } finally {
      setGeneratingType(null);
    }
  };

  const handleCopyText = (art: StudioArtifact) => {
    let text = `# ${art.title}\n\n${art.keyTakeaway || ""}\n\n`;
    if (art.summarySections) {
      text += art.summarySections
        .map((s) => `## ${s.heading}\n${s.bullets.map((b) => `- ${b}`).join("\n")}`)
        .join("\n\n");
    } else if (art.tableHeaders && art.tableRows) {
      text += [art.tableHeaders.join("\t"), ...art.tableRows.map((r) => r.join("\t"))].join("\n");
    }
    navigator.clipboard.writeText(text);
    setCopiedId(art.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDownloadCsv = (art: StudioArtifact) => {
    if (!art.tableHeaders || !art.tableRows) return;
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [
      art.tableHeaders.map(esc).join(","),
      ...art.tableRows.map((r) => r.map(esc).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${art.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSvg = (art: StudioArtifact) => {
    const cleanSvg = sanitizeSvg(art.svgCode);
    if (!cleanSvg) return;
    const blob = new Blob([cleanSvg], { type: "image/svg+xml;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${art.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const infographicTheme =
    INFOGRAPHIC_THEME_CLASSES[activeArtifact?.customization?.infographicTheme || "ecological_teal"];
  const infographicCols =
    activeArtifact?.customization?.infographicLayout === "portrait_summary"
      ? "grid-cols-1"
      : "grid-cols-2";

  return (
    <aside className="flex h-full flex-col bg-[var(--bg-surface)]">
      {/* Studio Header */}
      <div className="border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-[#015193] dark:text-[#87B9CF]" />
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">Studio</h2>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
            {activeSources.length} source{activeSources.length === 1 ? "" : "s"}
          </span>
        </div>

        <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
          Select an output format below to customize structure, focus, detail level, and language.
        </p>

        {/* 4 Customizable Studio Options: Summary, Infographic, Table, Graphic */}
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {STUDIO_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const busy = generatingType === tool.type;
            return (
              <button
                key={tool.type}
                type="button"
                disabled={activeSources.length === 0 || generatingType !== null}
                onClick={() => openCustomizeModal(tool.type)}
                className="group flex flex-col items-start rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5 text-left transition hover:border-[#015193] hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-45 dark:hover:border-[#87B9CF]"
              >
                <div className="flex w-full items-center justify-between">
                  <Icon className="h-4 w-4 text-[#015193] dark:text-[#87B9CF]" />
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#015193]" />
                  ) : (
                    <span
                      title={`Customize ${tool.label}`}
                      className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[9px] font-semibold text-[var(--text-secondary)] transition group-hover:bg-[#015193]/10 group-hover:text-[#015193] dark:group-hover:text-[#87B9CF]"
                    >
                      <SlidersHorizontal className="h-2.5 w-2.5" />
                      Customize
                    </span>
                  )}
                </div>
                <span className="mt-1.5 font-display text-xs font-bold text-[var(--text-primary)]">
                  {tool.label}
                </span>
                <span className="text-[10px] leading-tight text-[var(--text-secondary)]">
                  {tool.desc}
                </span>
              </button>
            );
          })}
        </div>

        {error && (
          <p className="mt-2 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
      </div>

      {/* Generated Studio Outputs */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {generatingType && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[#015193]/30 bg-[#015193]/8 px-3.5 py-3 text-xs text-[var(--text-primary)]">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#015193]" />
            <span>
              Generating customized <strong className="capitalize">{generatingType}</strong> from{" "}
              {activeSources.length} checked source{activeSources.length === 1 ? "" : "s"}…
            </span>
          </div>
        )}

        {artifacts.length === 0 && !generatingType ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-5 text-center text-xs text-[var(--text-secondary)]">
            Click <strong>Summary / Report</strong>, <strong>Infographic</strong>,{" "}
            <strong>Table</strong>, or <strong>Graphic</strong> to customize formatting, depth, and
            focus instructions before generating.
          </div>
        ) : artifacts.length > 0 ? (
          <>
            {/* Tabs for multiple generated outputs */}
            {artifacts.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {artifacts.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setActiveArtifactId(a.id)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold capitalize transition ${
                      activeArtifact?.id === a.id
                        ? "bg-[#015193] text-white"
                        : "bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {a.type}
                  </button>
                ))}
              </div>
            )}

            {activeArtifact && (
              <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-block rounded bg-[#015193]/12 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#015193] dark:text-[#87B9CF]">
                        {activeArtifact.type} • {activeArtifact.sourceCount} sources
                      </span>
                      {activeArtifact.customizationSummary && (
                        <span className="truncate rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 text-[10px] font-medium capitalize text-[var(--text-secondary)]">
                          {activeArtifact.customizationSummary}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-sm font-bold text-[var(--text-primary)]">
                      {activeArtifact.title}
                    </h3>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={activeSources.length === 0 || generatingType !== null}
                      onClick={() =>
                        openCustomizeModal(activeArtifact.type, activeArtifact.customization)
                      }
                      title="Customize & Regenerate"
                      className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[#015193]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                    {(activeArtifact.type === "summary" || activeArtifact.type === "table") && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(activeArtifact)}
                        title="Copy"
                        className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
                      >
                        {copiedId === activeArtifact.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    {activeArtifact.type === "table" && (
                      <button
                        type="button"
                        onClick={() => handleDownloadCsv(activeArtifact)}
                        title="Download CSV"
                        className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {activeArtifact.type === "graphic" && safeSvgCode && (
                      <button
                        type="button"
                        onClick={() => handleDownloadSvg(activeArtifact)}
                        title="Download SVG"
                        className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const remaining = artifacts.filter((x) => x.id !== activeArtifact.id);
                        setArtifacts(remaining);
                        if (activeArtifactId === activeArtifact.id) {
                          setActiveArtifactId(remaining[0]?.id ?? null);
                        }
                      }}
                      title="Delete output"
                      className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {activeArtifact.keyTakeaway && (
                  <p className="rounded-xl bg-[var(--bg-secondary)] p-2.5 text-xs leading-relaxed text-[var(--text-primary)]">
                    {activeArtifact.keyTakeaway}
                  </p>
                )}

                {/* 1. SUMMARY */}
                {activeArtifact.type === "summary" && activeArtifact.summarySections && (
                  <div className="space-y-3">
                    {activeArtifact.summarySections.map((sec, idx) => (
                      <div key={idx} className="space-y-1">
                        <h4 className="font-display text-xs font-bold uppercase tracking-wide text-[#015193] dark:text-[#87B9CF]">
                          {sec.heading}
                        </h4>
                        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {sec.bullets.map((b, j) => (
                            <li key={j}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {/* 2. INFOGRAPHIC */}
                {activeArtifact.type === "infographic" && (
                  <div className="space-y-3">
                    {activeArtifact.infographicStats && (
                      <div className={`grid gap-2 ${infographicCols}`}>
                        {activeArtifact.infographicStats.map((st, idx) => (
                          <div
                            key={idx}
                            className={`rounded-xl border p-2.5 ${infographicTheme.statCard}`}
                          >
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                              {st.label}
                            </div>
                            <div className={`mt-0.5 font-display text-base font-bold ${infographicTheme.statValue}`}>
                              {st.value}
                            </div>
                            <div className="mt-0.5 text-[10px] leading-tight text-[var(--text-secondary)]">
                              {st.note}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {activeArtifact.infographicPillars && (
                      <div className="space-y-2">
                        {activeArtifact.infographicPillars.map((p, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--text-primary)]">{p.title}</span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                  p.status === "caution"
                                    ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                                    : p.status === "action"
                                    ? "bg-[#015193]/15 text-[#015193] dark:text-[#87B9CF]"
                                    : "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
                                }`}
                              >
                                {p.status}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                              {p.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. TABLE */}
                {activeArtifact.type === "table" &&
                  activeArtifact.tableHeaders &&
                  activeArtifact.tableRows && (
                    <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                      <table className="w-full border-collapse text-left text-[11px]">
                        <thead>
                          <tr className="bg-[var(--bg-tertiary)] text-[var(--text-primary)]">
                            {activeArtifact.tableHeaders.map((h, i) => (
                              <th key={i} className="border-b border-[var(--border-subtle)] px-2.5 py-2 font-semibold">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {activeArtifact.tableRows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="border-b border-[var(--border-subtle)] last:border-none"
                            >
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-2.5 py-2 align-top text-[var(--text-secondary)]">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                {/* 4. GRAPHIC (SVG) */}
                {activeArtifact.type === "graphic" && safeSvgCode && (
                  <div className="space-y-2">
                    <div
                      className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white p-2"
                      dangerouslySetInnerHTML={{ __html: safeSvgCode }}
                    />
                    {activeArtifact.graphicCaption && (
                      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {activeArtifact.graphicCaption}
                      </p>
                    )}
                  </div>
                )}

                <p className="border-t border-[var(--border-subtle)]/70 pt-2 text-[10px] leading-snug text-[var(--text-secondary)]">
                  Indicative upstream regulatory synthesis only — not an official DENR ECC, PAMB
                  clearance, or NCIP Living Consent (FPIC) determination.
                </p>
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* NotebookLM-Style Per-Tool Customize Modal */}
      {customizingTool && activeToolDef && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Customize ${activeToolDef.label}`}
        >
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#015193]/12 text-[#015193] dark:bg-[#87B9CF]/20 dark:text-[#87B9CF]">
                  <activeToolDef.icon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    Customize {activeToolDef.label}
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Grounded in {activeSources.length} checked source
                    {activeSources.length === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingTool(null)}
                aria-label="Close customization dialog"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Form Body */}
            <form
              id="studio-customize-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleGenerate(customizingTool, draftConfig);
              }}
              className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs"
            >
              {/* Language & Detail Level Row */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="studio-opt-language"
                    className="block font-semibold text-[var(--text-primary)]"
                  >
                    Output Language
                  </label>
                  <select
                    id="studio-opt-language"
                    value={draftConfig.language || language}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        language: e.target.value as SupportedLanguage,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  >
                    {LANGUAGE_CHOICES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="block font-semibold text-[var(--text-primary)]">
                    Level of Detail
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-0.5">
                    {(["concise", "standard", "detailed"] as StudioDetailLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setDraftConfig((prev) => ({ ...prev, detailLevel: lvl }))}
                        className={`rounded-md py-1.5 text-[11px] font-semibold capitalize transition ${
                          (draftConfig.detailLevel || "standard") === lvl
                            ? "bg-[#015193] text-white"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 1. SUMMARY-SPECIFIC OPTIONS */}
              {customizingTool === "summary" && (
                <>
                  <div>
                    <span className="block font-semibold text-[var(--text-primary)]">
                      Report Format
                    </span>
                    <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {REPORT_FORMATS.map((fmt) => {
                        const selected = (draftConfig.reportFormat || "briefing_doc") === fmt.value;
                        return (
                          <button
                            key={fmt.value}
                            type="button"
                            onClick={() =>
                              setDraftConfig((prev) => ({ ...prev, reportFormat: fmt.value }))
                            }
                            className={`rounded-xl border px-3 py-2 text-left transition ${
                              selected
                                ? "border-[#015193] bg-[#015193]/10"
                                : "border-[var(--border-subtle)] bg-[var(--bg-secondary)] hover:border-[#015193]/50"
                            }`}
                          >
                            <div className="font-semibold text-[var(--text-primary)]">{fmt.label}</div>
                            <div className="text-[10px] text-[var(--text-secondary)]">{fmt.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="studio-opt-structure"
                      className="block font-semibold text-[var(--text-primary)]"
                    >
                      Structure Style
                    </label>
                    <select
                      id="studio-opt-structure"
                      value={draftConfig.structureStyle || "sections_bullets"}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          structureStyle: e.target.value as StudioCustomizationOptions["structureStyle"],
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    >
                      <option value="sections_bullets">Themed Sections &amp; Cited Bullets</option>
                      <option value="narrative_brief">Analytical Narrative Paragraphs</option>
                      <option value="action_checklist">Sequential Action &amp; Safeguard Checklist</option>
                    </select>
                  </div>
                </>
              )}

              {/* 2. INFOGRAPHIC-SPECIFIC OPTIONS */}
              {customizingTool === "infographic" && (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="studio-opt-infographic-layout"
                        className="block font-semibold text-[var(--text-primary)]"
                      >
                        Orientation / Layout
                      </label>
                      <select
                        id="studio-opt-infographic-layout"
                        value={draftConfig.infographicLayout || "bento_cards"}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            infographicLayout:
                              e.target.value as StudioCustomizationOptions["infographicLayout"],
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                      >
                        <option value="bento_cards">Bento Metric Grid (2-col)</option>
                        <option value="landscape_overview">Wide Dashboard Overview</option>
                        <option value="portrait_summary">Portrait Briefing Stack (1-col)</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="studio-opt-infographic-theme"
                        className="block font-semibold text-[var(--text-primary)]"
                      >
                        Visual Theme
                      </label>
                      <select
                        id="studio-opt-infographic-theme"
                        value={draftConfig.infographicTheme || "ecological_teal"}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            infographicTheme:
                              e.target.value as StudioCustomizationOptions["infographicTheme"],
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                      >
                        <option value="ecological_teal">Ecological Teal (RE Compass)</option>
                        <option value="editorial_slate">Editorial Slate</option>
                        <option value="field_amber">Field Briefing Amber</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="studio-opt-infographic-focus"
                      className="block font-semibold text-[var(--text-primary)]"
                    >
                      Content Emphasis
                    </label>
                    <select
                      id="studio-opt-infographic-focus"
                      value={draftConfig.infographicFocus || "thresholds_metrics"}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          infographicFocus:
                            e.target.value as StudioCustomizationOptions["infographicFocus"],
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    >
                      <option value="thresholds_metrics">Key Thresholds, Distances &amp; Rules</option>
                      <option value="safeguards_comparison">NO-GO vs. Conditional Safeguards</option>
                      <option value="permitting_timeline">Permitting &amp; Consent Milestones</option>
                    </select>
                  </div>
                </>
              )}

              {/* 3. TABLE-SPECIFIC OPTIONS */}
              {customizingTool === "table" && (
                <>
                  <div>
                    <label
                      htmlFor="studio-opt-table-preset"
                      className="block font-semibold text-[var(--text-primary)]"
                    >
                      Table Structure Preset
                    </label>
                    <select
                      id="studio-opt-table-preset"
                      value={draftConfig.tablePreset || "compliance_matrix"}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          tablePreset: e.target.value as StudioCustomizationOptions["tablePreset"],
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    >
                      <option value="compliance_matrix">Statutory Compliance Matrix</option>
                      <option value="permit_checklist">Permit &amp; Agency Sequence Checklist</option>
                      <option value="threshold_comparison">Safeguard Threshold &amp; Spatial Buffer Comparison</option>
                      <option value="stakeholder_roles">Stakeholder Rights &amp; Consultation Roles</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="studio-opt-custom-columns"
                      className="block font-semibold text-[var(--text-primary)]"
                    >
                      Custom Columns{" "}
                      <span className="font-normal text-[var(--text-secondary)]">
                        (optional, comma-separated)
                      </span>
                    </label>
                    <input
                      id="studio-opt-custom-columns"
                      type="text"
                      value={draftConfig.customColumns || ""}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({ ...prev, customColumns: e.target.value }))
                      }
                      placeholder="e.g. Statute, Trigger, Issuing Agency, Required Consent, Lead Time"
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    />
                  </div>

                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.includeCitationColumn ?? true}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          includeCitationColumn: e.target.checked,
                        }))
                      }
                      className="accent-[#015193]"
                    />
                    <span className="font-medium text-[var(--text-primary)]">
                      Include dedicated source citation column
                    </span>
                  </label>
                </>
              )}

              {/* 4. GRAPHIC (SVG)-SPECIFIC OPTIONS */}
              {customizingTool === "graphic" && (
                <>
                  <div>
                    <label
                      htmlFor="studio-opt-diagram-type"
                      className="block font-semibold text-[var(--text-primary)]"
                    >
                      Diagram Architecture
                    </label>
                    <select
                      id="studio-opt-diagram-type"
                      value={draftConfig.diagramType || "permitting_flowchart"}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          diagramType: e.target.value as StudioCustomizationOptions["diagramType"],
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    >
                      <option value="permitting_flowchart">Permitting &amp; Living Consent Flowchart</option>
                      <option value="governance_map">Agency &amp; Institutional Governance Map</option>
                      <option value="spatial_cross_section">Spatial Buffer &amp; Siting Zones Diagram</option>
                      <option value="decision_tree">Site Screening Decision Tree (GO / NO-GO)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="studio-opt-diagram-complexity"
                        className="block font-semibold text-[var(--text-primary)]"
                      >
                        Visual Complexity
                      </label>
                      <select
                        id="studio-opt-diagram-complexity"
                        value={draftConfig.diagramComplexity || "overview"}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            diagramComplexity:
                              e.target.value as StudioCustomizationOptions["diagramComplexity"],
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                      >
                        <option value="overview">Clean Overview (4–6 nodes)</option>
                        <option value="detailed">Detailed Workflow (7–10 nodes)</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="studio-opt-diagram-palette"
                        className="block font-semibold text-[var(--text-primary)]"
                      >
                        Color Palette
                      </label>
                      <select
                        id="studio-opt-diagram-palette"
                        value={draftConfig.diagramPalette || "ecological_teal"}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            diagramPalette:
                              e.target.value as StudioCustomizationOptions["diagramPalette"],
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                      >
                        <option value="ecological_teal">Ecological Teal</option>
                        <option value="slate_monochrome">Slate Monochrome</option>
                        <option value="high_contrast">High-Contrast Risk Coded</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* Focus / Custom Instructions */}
              <div>
                <label
                  htmlFor="studio-opt-focus"
                  className="block font-semibold text-[var(--text-primary)]"
                >
                  Focus / Custom Instructions{" "}
                  <span className="font-normal text-[var(--text-secondary)]">(optional)</span>
                </label>
                <textarea
                  id="studio-opt-focus"
                  rows={3}
                  value={draftConfig.focusTopic || ""}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({ ...prev, focusTopic: e.target.value }))
                  }
                  placeholder={activeToolDef.promptPlaceholder}
                  className="mt-1.5 w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {activeToolDef.suggestions.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setDraftConfig((prev) => ({ ...prev, focusTopic: chip }))}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2 py-1 text-left text-[10px] text-[var(--text-secondary)] transition hover:border-[#015193] hover:text-[#015193] dark:hover:text-[#87B9CF]"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
            </form>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-5 py-3">
              <button
                type="button"
                onClick={() => setCustomizingTool(null)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="studio-customize-form"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#013F75]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate {activeToolDef.label}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
