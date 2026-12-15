"use client";

import React, { useState } from "react";
import { ShieldCheck, Compass, AlertTriangle, Lock } from "lucide-react";

interface DisclaimerModalProps {
  onAccept: () => void;
}

export function DisclaimerModal({ onAccept }: DisclaimerModalProps) {
  const [ackSafeguards, setAckSafeguards] = useState(false);
  const [ackGovernance, setAckGovernance] = useState(false);

  const canProceed = ackSafeguards && ackGovernance;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-6 shadow-2xl md:p-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#006D77]/12 text-[#006D77] dark:bg-[#1496A3]/20 dark:text-[#1496A3]">
            <Compass className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#006D77] dark:text-[#1496A3]">
              Responsible Energy Initiative Philippines (REI PH)
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              RE Compass — Disclaimer &amp; Data Governance
            </h1>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 text-sm leading-relaxed text-[var(--text-secondary)]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              <strong className="text-[var(--text-primary)]">Upstream Safeguarding Decision Support Only:</strong>{" "}
              RE Compass is designed for early participatory spatial screening and regulatory orientation before capital
              is committed. It does <em>not</em> replace statutory permitting, DENR-EMB Environmental Compliance
              Certificates (ECC), Protected Area Management Board (PAMB) clearances, or formal NCIP{" "}
              <strong className="text-[var(--text-primary)]">Living Consent (FPIC)</strong> processes.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#006D77] dark:text-[#1496A3]" />
            <p>
              <strong className="text-[var(--text-primary)]">Community Shield &amp; Commercial Neutrality:</strong>{" "}
              To protect Indigenous Peoples and local customary stewards, ancestral domain coordinates are generalized to
              a 1 km grid on public access tiers. Map faces remain commercially neutral and do not endorse or advertise
              private developers.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--border-subtle)] p-3 text-sm hover:border-[#006D77]/60">
            <input
              type="checkbox"
              checked={ackSafeguards}
              onChange={(e) => setAckSafeguards(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#006D77]"
            />
            <span className="text-[var(--text-primary)]">
              I understand that RE Compass outputs are indicative upstream safeguarding baselines and must be verified
              with affected communities, host LGUs, and statutory agencies.
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--border-subtle)] p-3 text-sm hover:border-[#006D77]/60">
            <input
              type="checkbox"
              checked={ackGovernance}
              onChange={(e) => setAckGovernance(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#006D77]"
            />
            <span className="text-[var(--text-primary)]">
              I agree to respect RE Compass data governance rules, including Community Shield masking and
              rights-respecting engagement standards.
            </span>
          </label>
        </div>

        <div className="mt-6 flex items-center justify-between gap-4">
          <span className="text-xs text-[var(--text-secondary)]">Beta v0.1 • OpenStreetMap + Grounded Gemini</span>
          <button
            type="button"
            disabled={!canProceed}
            onClick={onAccept}
            className="inline-flex items-center gap-2 rounded-xl bg-[#006D77] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#00565E] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ShieldCheck className="h-4 w-4" />
            Accept &amp; Continue to Access Gate
          </button>
        </div>
      </div>
    </div>
  );
}
