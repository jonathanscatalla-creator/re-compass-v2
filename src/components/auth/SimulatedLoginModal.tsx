"use client";

import React, { useEffect, useState } from "react";
import { Shield, Building2, Users, LogIn, Lock, Database, Loader2, KeyRound, ArrowRightLeft } from "lucide-react";
import type { AccessTier, AccessUser } from "@/lib/types";

import type { LoginTokensArg } from "@/context/AppStateContext";

interface SimulatedLoginModalProps {
  onLogin: (user: AccessUser, tokenArg?: string | LoginTokensArg | null) => void;
}

type RegularTier = Exclude<AccessTier, "admin">;
type LoginView = "regular" | "admin";

export const DEMO_USERS: Record<RegularTier, AccessUser> = {
  tier1_public: {
    tier: "tier1_public",
    label: "Tier 1 — Public & Community",
    organization: "Public Commons / Civil Society",
    email: "community@rei-ph.org",
    canViewUnmaskedAncestral: false,
    canExportClupScreening: false,
    isAdmin: false,
  },
  tier2_lgu: {
    tier: "tier2_lgu",
    label: "Tier 2 — LGU / Local Planner",
    organization: "Municipal Planning & Development Office (MPDO)",
    email: "planner@lgu.gov.ph",
    canViewUnmaskedAncestral: false,
    canExportClupScreening: true,
    isAdmin: false,
  },
  tier3_regulator: {
    tier: "tier3_regulator",
    label: "Tier 3 — National Regulator",
    organization: "DENR / DOE / NCIP Safeguards Desk",
    email: "safeguards@regulator.gov.ph",
    canViewUnmaskedAncestral: true,
    canExportClupScreening: true,
    isAdmin: false,
  },
};

export function createAdminUser(email: string): AccessUser {
  return {
    tier: "admin",
    label: "Administrator — Database Governance",
    organization: "REI PH Spatial Data Administration",
    email: email.trim(),
    canViewUnmaskedAncestral: true,
    canExportClupScreening: true,
    isAdmin: true,
  };
}

export function SimulatedLoginModal({ onLogin }: SimulatedLoginModalProps) {
  const [loginView, setLoginView] = useState<LoginView>("regular");
  const [selectedTier, setSelectedTier] = useState<RegularTier>("tier1_public");
  const [email, setEmail] = useState(DEMO_USERS.tier1_public.email);
  const [passcode, setPasscode] = useState("RECOMPASS-BETA");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [adminMode, setAdminMode] = useState<"loading" | "env" | "claimed" | "unclaimed">("loading");
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (loginView !== "admin") return;
    let active = true;
    setAdminMode("loading");
    setAuthError(null);
    fetch("/api/admin/auth/status")
      .then((res) => res.json())
      .then((data: { mode?: "env" | "claimed" | "unclaimed" }) => {
        if (!active) return;
        setAdminMode(data.mode || "unclaimed");
      })
      .catch(() => {
        if (active) setAdminMode("unclaimed");
      });
    return () => {
      active = false;
    };
  }, [loginView]);

  const handleSelectRegularTier = (tier: RegularTier) => {
    setSelectedTier(tier);
    setAuthError(null);
    setEmail(DEMO_USERS[tier].email);
    setPasscode("RECOMPASS-BETA");
  };

  const handleSwitchView = (nextView: LoginView) => {
    setLoginView(nextView);
    setAuthError(null);
    setConfirmPasscode("");
    if (nextView === "admin") {
      setEmail("");
      setPasscode("");
    } else {
      setEmail(DEMO_USERS[selectedTier].email);
      setPasscode("RECOMPASS-BETA");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (loginView === "regular") {
      const base = DEMO_USERS[selectedTier];
      const userEmail = email.trim() || base.email;
      setSubmitting(true);
      try {
        const res = await fetch("/api/auth/tier-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tier: selectedTier, email: userEmail }),
        });
        const data = (await res.json()) as { token?: string; error?: string };
        if (!res.ok || !data.token) {
          throw new Error(data.error || "Failed to initialize access tier session.");
        }
        onLogin(
          {
            ...base,
            email: userEmail,
          },
          { tierToken: data.token }
        );
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : "Failed to initialize access tier session."
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (adminMode === "unclaimed") {
      if (passcode.length < 8) {
        setAuthError("Admin passcode must be at least 8 characters.");
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError("Passcodes do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint =
        adminMode === "unclaimed" ? "/api/admin/auth/setup" : "/api/admin/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          passcode,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        email?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        throw new Error(data.error || "Administrator authentication failed.");
      }

      onLogin(createAdminUser(data.email || email), data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Administrator authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const isAdminView = loginView === "admin";

  return (
    <div className="rei-batik-pattern fixed inset-0 z-50 flex items-center justify-center bg-[#192B41]/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="rei-spectrum-bar h-1 w-full" aria-hidden="true" />
        <div className="p-6 md:p-8">
          {/* Header + Mode Switch Button */}
          <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#015193] dark:text-[#87B9CF]">
                {isAdminView ? <Database className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                <span>Access Gate</span>
                <span aria-hidden="true">·</span>
                <span>{isAdminView ? "Administrator Login" : "Regular User Login"}</span>
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)]">
                {isAdminView ? "Administrator Sign In" : "Select Clearance Tier & Sign In"}
              </h2>
              <p className="mt-1 text-sm text-[var(--text-body)]">
                {isAdminView
                  ? "Sign in with administrator credentials to add, modify, or remove spatial feature records and metadata."
                  : "Choose your stakeholder clearance tier to enter RE Compass Horizon and Notebook."}
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleSwitchView(isAdminView ? "regular" : "admin")}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#015193] hover:text-[#015193] dark:hover:border-[#87B9CF] dark:hover:text-[#87B9CF]"
            >
              <ArrowRightLeft className="h-3.5 w-3.5 text-[#015193] dark:text-[#87B9CF]" />
              {isAdminView ? "Switch to Regular User Login" : "Switch to Admin Login"}
            </button>
          </div>

          {/* Regular User Clearance Tier Cards (only shown in Regular User view) */}
          {!isAdminView && (
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  {
                    tier: "tier1_public" as RegularTier,
                    title: "Tier 1: Public",
                    subtitle: "Community / CSO",
                    desc: "1km Community Shield masking active on ancestral domains.",
                    icon: Users,
                  },
                  {
                    tier: "tier2_lgu" as RegularTier,
                    title: "Tier 2: LGU",
                    subtitle: "MPDO / Planner",
                    desc: "CLUP screening export enabled; Community Shield preserved.",
                    icon: Building2,
                  },
                  {
                    tier: "tier3_regulator" as RegularTier,
                    title: "Tier 3: Regulator",
                    subtitle: "DENR / DOE / NCIP",
                    desc: "Unmasked ancestral boundaries with audit banner.",
                    icon: Shield,
                  },
                ] as const
              ).map((card) => {
                const Icon = card.icon;
                const active = selectedTier === card.tier;
                return (
                  <button
                    key={card.tier}
                    type="button"
                    onClick={() => handleSelectRegularTier(card.tier)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      active
                        ? "border-[#015193] bg-[#E5F0F6] ring-1 ring-[#015193] dark:border-[#87B9CF] dark:bg-[#1E344D] dark:ring-[#87B9CF]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-secondary)] hover:border-[#015193]/50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0 text-[#015193] dark:text-[#87B9CF]" />
                      <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                        {card.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-[#015193] dark:text-[#87B9CF]">
                      {card.subtitle}
                    </p>
                    <p className="mt-1.5 text-xs leading-snug text-[var(--text-secondary)]">
                      {card.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {isAdminView && adminMode === "loading" ? (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-4 text-xs text-[var(--text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[#015193] dark:text-[#87B9CF]" />
                Checking administrator authentication configuration…
              </div>
            ) : isAdminView && adminMode === "unclaimed" ? (
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4">
                <div className="flex items-start gap-2.5">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#015193] dark:text-[#87B9CF]" />
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                      First-Run Administrator Setup
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      No admin passcode is configured yet. Claim administrator access by setting a passcode (hashed on the server with scrypt). You can also override it anytime via <code className="font-mono text-[11px]">ADMIN_PASSCODE</code>.
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Admin Email
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      placeholder="Enter authorized admin email"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[#015193] dark:focus:border-[#87B9CF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Create Passcode (min 8 chars)
                    </label>
                    <input
                      type="password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Enter passcode"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[#015193] dark:focus:border-[#87B9CF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Confirm Passcode
                    </label>
                    <input
                      type="password"
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Re-enter passcode"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[#015193] dark:focus:border-[#87B9CF]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    {isAdminView ? "Administrator Email" : "Simulated Institutional Email"}
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete={isAdminView ? "username" : "off"}
                    placeholder={isAdminView ? "Enter authorized admin email" : undefined}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[#015193] dark:focus:border-[#87B9CF]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    {isAdminView ? "Admin Passcode" : "Demo Passcode"}
                  </label>
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    required
                    autoComplete={isAdminView ? "current-password" : "off"}
                    placeholder={isAdminView ? "Enter admin passcode" : undefined}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[#015193] dark:focus:border-[#87B9CF]"
                  />
                </div>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-[var(--text-secondary)]">
                {isAdminView
                  ? "Verified on the server — grants access to the Feature Database console."
                  : "Simulated clearance tier for beta demonstration — no external auth required."}
              </span>
              <button
                type="submit"
                disabled={submitting || (isAdminView && adminMode === "loading")}
                className="inline-flex items-center gap-2 rounded-xl bg-[#015193] px-5 py-2.5 text-sm font-semibold text-[#FDF8F0] transition hover:bg-[#013F75] disabled:opacity-50 dark:bg-[#004FFF] dark:hover:bg-[#0040D4]"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                {isAdminView
                  ? adminMode === "unclaimed"
                    ? "Claim Admin & Enter"
                    : "Sign In as Admin"
                  : "Enter RE Compass"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
