"use client";

import React from "react";
import { useTheme } from "next-themes";
import {
  Map,
  BookOpen,
  Database,
  Sun,
  Moon,
  Shield,
  Globe,
  UserCircle2,
  LogOut,
} from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import { ReiLogoMark, SpectrumStrip } from "@/components/brand/ReiLogoMark";
import type { AccessTier, StakeholderLens, SupportedLanguage } from "@/lib/types";

const LENS_OPTIONS: { value: StakeholderLens; label: string }[] = [
  { value: "general", label: "Lens: General" },
  { value: "community_ip", label: "Lens: Community / IP" },
  { value: "lgu", label: "Lens: LGU Planner" },
  { value: "regulator", label: "Lens: Regulator" },
  { value: "ecologist", label: "Lens: Ecologist" },
  { value: "developer", label: "Lens: Developer" },
];

const LANGUAGE_OPTIONS: { value: SupportedLanguage; label: string }[] = [
  { value: "en", label: "English" },
  { value: "tl", label: "Tagalog / Taglish" },
  { value: "ceb", label: "Cebuano" },
  { value: "ilo", label: "Ilocano" },
  { value: "hil", label: "Hiligaynon" },
];

export function GlobalHeader() {
  const { theme, setTheme } = useTheme();
  const { mode, setMode, lens, setLens, language, setLanguage, user, switchRegularTier, logout } = useAppState();

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur">
      <SpectrumStrip className="h-[3px] w-full" />
      <div className="flex h-14 items-center justify-between gap-4 px-4 lg:px-6">
        {/* Brand + Workspace Mode Switcher */}
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => setMode("gateway")}
            className="flex items-center gap-2.5 px-1 py-1 text-left transition hover:opacity-85 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004FFF]"
            title="Return to RE Compass Gateway"
          >
            <ReiLogoMark size={32} />
            <div className="hidden sm:block">
              <div className="font-display text-sm font-bold leading-none tracking-tight text-[var(--text-primary)] whitespace-nowrap">
                RE COMPASS
              </div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] whitespace-nowrap">
                REI Philippines
              </div>
            </div>
          </button>

          <nav
            aria-label="Workspace switcher"
            className="flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setMode("horizon")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                mode === "horizon"
                  ? "bg-[#015193] text-[#FDF8F0] shadow-sm dark:bg-[#004FFF]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Map className="h-3.5 w-3.5" />
              Horizon
            </button>
            <button
              type="button"
              onClick={() => setMode("notebook")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                mode === "notebook"
                  ? "bg-[#015193] text-[#FDF8F0] shadow-sm dark:bg-[#004FFF]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Notebook
            </button>
            {user?.isAdmin && (
              <button
                type="button"
                onClick={() => setMode("admin")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  mode === "admin"
                    ? "bg-[#015193] text-[#FDF8F0] shadow-sm dark:bg-[#004FFF]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Database className="h-3.5 w-3.5" />
                Database
              </button>
            )}
          </nav>
        </div>

        {/* Global Controls: Lens, Language, Role/Tier, Theme, Sign Out */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden items-center gap-1.5 md:flex">
            <UserCircle2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <select
              aria-label="Stakeholder Lens"
              value={lens}
              onChange={(e) => setLens(e.target.value as StakeholderLens)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] outline-none transition focus:border-[#015193] dark:focus:border-[#87B9CF]"
            >
              {LENS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden items-center gap-1.5 lg:flex">
            <Globe className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] outline-none transition focus:border-[#015193] dark:focus:border-[#87B9CF]"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {user && (
            <div className="flex items-center gap-1.5">
              <Shield className="hidden h-3.5 w-3.5 text-[#015193] dark:text-[#87B9CF] sm:block" />
              {user.isAdmin ? (
                <span
                  title={`Signed in as Administrator (${user.email})`}
                  className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-bold text-[#015193] dark:text-[#87B9CF] whitespace-nowrap"
                >
                  Administrator
                </span>
              ) : (
                <select
                  aria-label="Simulated Clearance Tier"
                  value={user.tier}
                  onChange={(e) => {
                    const nextTier = e.target.value as Exclude<AccessTier, "admin">;
                    void switchRegularTier(nextTier);
                  }}
                  className="rounded-lg border border-[#015193]/35 bg-[#E5F0F6] px-2.5 py-1.5 text-xs font-semibold text-[#015193] outline-none transition focus:border-[#004FFF] dark:border-[#87B9CF]/40 dark:bg-[#1E344D] dark:text-[#87B9CF]"
                >
                  <option value="tier1_public">Tier 1: Public</option>
                  <option value="tier2_lgu">Tier 2: LGU</option>
                  <option value="tier3_regulator">Tier 3: Regulator</option>
                </select>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label="Toggle Light and Dark Mode"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] transition hover:border-[#015193]/50 hover:text-[var(--text-primary)]"
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-[#9DD478]" /> : <Moon className="h-4 w-4" />}
          </button>

          {user && (
            <button
              type="button"
              onClick={logout}
              title="Sign Out / Switch Account"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] transition hover:border-red-500/40 hover:text-red-600 dark:hover:text-red-400"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
