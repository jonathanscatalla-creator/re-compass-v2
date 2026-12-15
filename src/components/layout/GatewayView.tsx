"use client";

import React from "react";
import { Map, BookOpen, Database, ArrowRight } from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import { ReiLogoMark, SpectrumStrip } from "@/components/brand/ReiLogoMark";

const REI_VALUES = [
  { name: "Independent", line: "One neutral table that no single interest owns." },
  { name: "Collaborative", line: "Built with developers, government, civil society, and communities." },
  { name: "Evidence-led", line: "Proof over posture, grounded in shared transparent data." },
  { name: "Just & regenerative", line: "Social and ecological safety in the core, before ground breaks." },
  { name: "Practical", line: "Shared principles turned into working tools and prototypes." },
];

export function GatewayView() {
  const { setMode, user } = useAppState();
  const isAdmin = Boolean(user?.isAdmin);

  return (
    <main className="rei-batik-pattern relative min-h-[calc(100vh-3.75rem)] px-4 py-12 lg:px-8">
      <div className="mx-auto flex max-w-6xl flex-col justify-center">
        {/* Brand Hero Header */}
        <section className="mx-auto max-w-4xl text-center">
          <div className="inline-flex items-center gap-3 text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
            <span>Responsible Energy Initiative Philippines</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#015193] dark:text-[#87B9CF]">{user?.label}</span>
          </div>

          <h1 className="mx-auto mt-4 max-w-3xl font-display text-4xl font-bold leading-[1.08] tracking-tight text-[var(--text-primary)] [text-wrap:balance] sm:text-5xl">
            Speed never outruns social and ecological justice.
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[var(--text-body)]">
            RE Compass is a shared, independent workspace for the Philippine renewable energy sector. Screen project
            footprints against ecological, ancestral, and tenurial baselines and navigate statutory safeguards before
            harm gets locked in.
          </p>

          <div className="mx-auto mt-6 max-w-md">
            <SpectrumStrip className="h-[3px] w-full rounded-full" />
          </div>
        </section>

        {/* Primary Workspace Cards */}
        <section
          aria-label="Workspaces"
          className={`mt-10 grid gap-6 ${isAdmin ? "md:grid-cols-3" : "md:grid-cols-2"}`}
        >
          <button
            type="button"
            onClick={() => setMode("horizon")}
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#015193] dark:hover:border-[#87B9CF]"
          >
            <SpectrumStrip className="h-1 w-full opacity-85 transition group-hover:opacity-100" />
            <div className="flex flex-1 flex-col justify-between p-7">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E5F0F6] text-[#015193] transition group-hover:bg-[#015193] group-hover:text-[#FDF8F0] dark:bg-[#1E344D] dark:text-[#87B9CF] dark:group-hover:bg-[#004FFF]">
                    <Map className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
                    01 · Spatial Screener
                  </span>
                </div>
                <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Horizon
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-body)]">
                  Interactive Philippine map and real-time siting screener. Inspect power plants and DOE contracts across
                  Luzon, Visayas, and Mindanao, overlay protected areas and ancestral domains, and run area overlap
                  checks with Community Shield protection.
                </p>
                <div className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-xs font-medium text-[var(--text-secondary)]">
                  4-Level Geographic Filter · Laguna de Bay · Guimaras · San Miguel Bay · Siargao
                </div>
              </div>
              <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-[#015193] dark:text-[#87B9CF]">
                Open Horizon Map <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMode("notebook")}
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#5EA031] dark:hover:border-[#9DD478]"
          >
            <SpectrumStrip className="h-1 w-full opacity-85 transition group-hover:opacity-100" />
            <div className="flex flex-1 flex-col justify-between p-7">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF7E6] text-[#4E8A26] transition group-hover:bg-[#5EA031] group-hover:text-[#FDF8F0] dark:bg-[#1E344D] dark:text-[#9DD478] dark:group-hover:bg-[#5EA031]">
                    <BookOpen className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
                    02 · Knowledge Commons
                  </span>
                </div>
                <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Notebook
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-body)]">
                  Evidence-grounded regulatory repository powered by <strong>Aura</strong>. Search 75+ Philippine
                  energy laws, DENR/DOE/NCIP issuances, and jurisprudence, upload session PDFs, and generate plain-language
                  briefings, infographics, compliance tables, and governance diagrams.
                </p>
                <div className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-xs font-medium text-[var(--text-secondary)]">
                  Grounded Aura &amp; Studio · 6 Stakeholder Lenses · 5 Philippine Languages
                </div>
              </div>
              <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-[#4E8A26] dark:text-[#9DD478]">
                Open Notebook &amp; Aura <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </div>
            </div>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setMode("admin")}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#015193]/45 bg-[var(--bg-surface)] text-left shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#004FFF] dark:border-[#87B9CF]/40 dark:hover:border-[#87B9CF]"
            >
              <SpectrumStrip className="h-1 w-full opacity-95" />
              <div className="flex flex-1 flex-col justify-between p-7">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#192B41] text-[#FDF8F0] transition group-hover:bg-[#015193] dark:bg-[#004FFF]">
                      <Database className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
                      03 · Data Stewardship
                    </span>
                  </div>
                  <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                    Feature Database
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-body)]">
                    Administrator workspace to steward spatial datasets, add or update plant records and layer metadata,
                    resolve community issue reports, and inspect SHA-256 revision trails.
                  </p>
                  <div className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-xs font-medium text-[var(--text-secondary)]">
                    Power Plants Registry · 14 Spatial Layers · Live Map Sync
                  </div>
                </div>
                <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-[#015193] dark:text-[#87B9CF]">
                  Open Feature Database <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </div>
              </div>
            </button>
          )}
        </section>

        {/* REI PH Values & Consortium Grounding Strip */}
        <section
          aria-label="REI PH Principles"
          className="mt-10 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-6 py-5"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3.5 shrink-0">
              <ReiLogoMark size={38} />
              <div>
                <p className="font-display text-sm font-bold text-[var(--text-primary)]">
                  One independent table. The whole sector. Renewables built right.
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Convened across ICSC · Oxfam Pilipinas · FES Philippines · Forum for the Future · CentRE · BHRRC · OEP
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-2 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-3 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 xl:grid-cols-5">
              {REI_VALUES.map((val) => (
                <div key={val.name} title={val.line}>
                  <div className="font-display text-xs font-bold text-[#015193] dark:text-[#87B9CF]">
                    {val.name}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)] line-clamp-2">
                    {val.line}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
