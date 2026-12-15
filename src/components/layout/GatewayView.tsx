"use client";

import React from "react";
import { Map, BookOpen, Database, ArrowRight, ShieldCheck } from "lucide-react";
import { useAppState } from "@/context/AppStateContext";

export function GatewayView() {
  const { setMode, user } = useAppState();
  const isAdmin = Boolean(user?.isAdmin);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-6xl flex-col justify-center px-4 py-12">
      <div className="mb-10 text-center">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#006D77] dark:text-[#1496A3]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Responsible Energy Initiative Philippines (REI PH)</span>
          <span aria-hidden="true">·</span>
          <span>{user?.label}</span>
        </div>
        <h1 className="mx-auto mt-3 max-w-3xl font-display text-4xl font-bold tracking-tight text-[var(--text-primary)] [text-wrap:balance] sm:text-5xl">
          Upstream Safeguarding for Just Energy Transitions
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)]">
          Screen renewable energy sites against Philippine ecological, tenurial, and regulatory baselines before capital
          is committed. Choose a workspace to begin.
        </p>
      </div>

      <div className={`grid gap-6 ${isAdmin ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <button
          type="button"
          onClick={() => setMode("horizon")}
          className="group flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-7 text-left transition hover:border-[#006D77] dark:hover:border-[#1496A3]"
        >
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#006D77]/12 text-[#006D77] transition group-hover:bg-[#006D77] group-hover:text-white dark:bg-[#1496A3]/20 dark:text-[#1496A3]">
              <Map className="h-5 w-5" />
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold text-[var(--text-primary)]">Horizon</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              Interactive OpenStreetMap geospatial viewer and real-time siting screener. Explore Philippine power plants
              across Luzon, Visayas, and Mindanao, toggle ecological &amp; tenurial baselines, and run Turf.js area and
              overlap checks with Community Shield protection.
            </p>
            <div className="mt-4 text-xs text-[var(--text-secondary)]">
              4-Level Geographic Filter · Laguna de Bay · Guimaras · San Miguel Bay · Siargao
            </div>
          </div>
          <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#006D77] dark:text-[#1496A3]">
            Open Horizon Map <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode("notebook")}
          className="group flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-7 text-left transition hover:border-[#006D77] dark:hover:border-[#1496A3]"
        >
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#006D77]/12 text-[#006D77] transition group-hover:bg-[#006D77] group-hover:text-white dark:bg-[#1496A3]/20 dark:text-[#1496A3]">
              <BookOpen className="h-5 w-5" />
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold text-[var(--text-primary)]">Notebook</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              Grounded regulatory repository powered by <strong>Aura</strong>. Search 75+ Philippine energy laws,
              DENR/DOE/NCIP issuances, and jurisprudence, upload session PDFs, and generate Studio Summaries,
              Infographics, Tables, and Graphics.
            </p>
            <div className="mt-4 text-xs text-[var(--text-secondary)]">
              Grounded Aura + Studio · 6 Stakeholder Lenses · 5 PH Languages
            </div>
          </div>
          <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#006D77] dark:text-[#1496A3]">
            Open Notebook &amp; Aura <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
          </div>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setMode("admin")}
            className="group flex flex-col justify-between rounded-2xl border border-[#006D77]/45 bg-[var(--bg-secondary)] p-7 text-left transition hover:border-[#006D77] dark:border-[#1496A3]/45 dark:hover:border-[#1496A3]"
          >
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#006D77] text-white transition group-hover:bg-[#00565E] dark:bg-[#1496A3]">
                <Database className="h-5 w-5" />
              </div>
              <h2 className="mt-5 font-display text-2xl font-bold text-[var(--text-primary)]">
                Feature Database
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Administrator console to browse every spatial dataset in RE Compass, add new features, modify or extend
                feature metadata fields, remove obsolete records, and verify SHA-256 audit trails.
              </p>
              <div className="mt-4 text-xs text-[var(--text-secondary)]">
                Power Plants SQLite · All 14 Spatial Layers · Live Map Sync
              </div>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#006D77] dark:text-[#1496A3]">
              Open Feature Database <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </div>
          </button>
        )}
      </div>
    </main>
  );
}
