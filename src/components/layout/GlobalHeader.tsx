"use client";

import React from "react";
import { useTheme } from "next-themes";
import {
  Compass,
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
import { DEMO_USERS } from "@/components/auth/SimulatedLoginModal";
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
  const { mode, setMode, lens, setLens, language, setLanguage, user, loginAs, logout } = useAppState();

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/95 px-4 backdrop-blur">
      {/* Brand + Workspace Mode Switcher */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setMode("gateway")}
          className="flex items-center gap-2 text-left transition hover:opacity-85 shrink-0"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#006D77] text-white">
            <Compass className="h-4 w-4" />
          </div>
          <div className="hidden sm:block">
            <div className="font-display text-sm font-bold leading-none tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              RE COMPASS
            </div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-secondary)] whitespace-nowrap">
              Philippines · REI PH
            </div>
          </div>
        </button>

        <nav className="flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-0.5">
          <button
            type="button"
            onClick={() => setMode("horizon")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              mode === "horizon"
                ? "bg-[#006D77] text-white shadow-sm"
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
                ? "bg-[#006D77] text-white shadow-sm"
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
                  ? "bg-[#006D77] text-white shadow-sm"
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
      <div className="flex items-center gap-2">
        <div className="hidden items-center gap-1.5 md:flex">
          <UserCircle2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <select
            aria-label="Stakeholder Lens"
            value={lens}
            onChange={(e) => setLens(e.target.value as StakeholderLens)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[#006D77]"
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
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[#006D77]"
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
            <Shield className="hidden h-3.5 w-3.5 text-[#006D77] dark:text-[#1496A3] sm:block" />
            {user.isAdmin ? (
              <span
                title={`Signed in as Administrator (${user.email})`}
                className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-[#006D77] dark:text-[#1496A3] whitespace-nowrap"
              >
                Administrator
              </span>
            ) : (
              <select
                aria-label="Simulated Clearance Tier"
                value={user.tier}
                onChange={(e) => {
                  const nextTier = e.target.value as Exclude<AccessTier, "admin">;
                  if (DEMO_USERS[nextTier]) {
                    loginAs(DEMO_USERS[nextTier], null);
                  }
                }}
                className="rounded-lg border border-[#006D77]/35 bg-[#006D77]/8 px-2 py-1 text-xs font-semibold text-[#006D77] outline-none dark:border-[#1496A3]/40 dark:bg-[#1496A3]/15 dark:text-[#1496A3]"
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
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {user && (
          <button
            type="button"
            onClick={logout}
            title="Sign Out / Switch Account"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] transition hover:text-red-600"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </header>
  );
}
